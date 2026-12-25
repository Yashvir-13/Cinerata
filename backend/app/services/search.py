"""Hybrid problem search: keyword + pgvector + RRF + optional reranker + honest refusal."""

import logging
import math
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Self

import httpx
from pgvector.sqlalchemy import Vector
from sqlalchemy import Float, func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models import Film, NoteSearchIndex, SceneNote
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.chunk_kind import ChunkKind
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.schemas.search import SearchResponse, SearchResultItem
from app.services.http_retry import request_with_retry
from app.services.providers import EmbedderProtocol, RerankerProtocol
from app.services.storage import resolve_note_cover

NO_MATCHES_MESSAGE = "No matching scene notes yet."

_TOKEN_RE = re.compile(r"[a-z0-9]+")
_STOP_WORDS = frozenset(
    {
        "a",
        "an",
        "the",
        "in",
        "on",
        "at",
        "to",
        "for",
        "of",
        "with",
        "by",
        "from",
        "is",
        "are",
        "was",
        "were",
        "be",
        "how",
        "my",
        "our",
        "we",
        "i",
        "it",
        "this",
        "that",
        "and",
        "or",
    }
)

_GEMINI_EMBED_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent"
)
_COHERE_RERANK_URL = "https://api.cohere.com/v2/rerank"
_JINA_RERANK_URL = "https://api.jina.ai/v1/rerank"
_EMBEDDING_DIMENSIONS = 768
logger = logging.getLogger(__name__)


class EmbeddingUnavailableError(RuntimeError):
    """Raised when the embedding provider is missing credentials or fails."""


class RerankerUnavailableError(RuntimeError):
    """Raised when the optional reranker fails or hits rate limits."""


def reciprocal_rank_fusion(
    keyword_ids: Sequence[str],
    vector_ids: Sequence[str],
    k: int = 60,
) -> list[tuple[str, float]]:
    """Blend two ranked ID lists using RRF so hits ranked well in both rise to the top."""
    scores: dict[str, float] = {}

    for ranked_list in (keyword_ids, vector_ids):
        seen: set[str] = set()
        # Use deduplicated rank positions so a repeated ID cannot double-count one list.
        rank = 0
        for item_id in ranked_list:
            if item_id in seen:
                continue
            seen.add(item_id)
            rank += 1
            scores[item_id] = scores.get(item_id, 0.0) + 1.0 / (k + rank)

    return sorted(scores.items(), key=lambda pair: pair[1], reverse=True)


def build_index_chunks(note: SceneNote) -> list[dict[str, Any]]:
    """Build searchable text chunks from a Scene Note's populated sections and quotes."""
    chunks: list[dict[str, Any]] = [
        {"chunk_kind": ChunkKind.PROBLEM.value, "content": note.problem, "start_ms": None},
    ]
    if note.failed_attempt and note.failed_attempt.strip():
        chunks.append(
            {
                "chunk_kind": ChunkKind.FAILED_ATTEMPT.value,
                "content": note.failed_attempt,
                "start_ms": None,
            }
        )
    chunks.append({"chunk_kind": ChunkKind.FIX.value, "content": note.fix, "start_ms": None})
    if note.lesson and note.lesson.strip():
        chunks.append(
            {
                "chunk_kind": ChunkKind.LESSON.value,
                "content": note.lesson,
                "start_ms": None,
            }
        )
    for item in note.quotes_json:
        quote_text = str(item.get("quote") or "").strip()
        if not quote_text:
            continue
        chunks.append(
            {
                "chunk_kind": ChunkKind.QUOTE.value,
                "content": quote_text,
                "start_ms": item.get("start_ms"),
            }
        )
    return chunks


def _tokenize(text: str) -> set[str]:
    return {
        tok
        for tok in _TOKEN_RE.findall(text.lower())
        if tok not in _STOP_WORDS and len(tok) > 1
    }


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class GeminiEmbedder:
    """Calls Gemini gemini-embedding-001 requesting 768-dim vectors matching Postgres."""

    def __init__(
        self,
        *,
        api_key: str,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
    ) -> None:
        self._api_key = api_key.strip()
        self._http_client = http_client
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
    ) -> Self:
        return cls(api_key=settings.gemini_api_key, http_client=http_client)

    async def embed(self, text: str) -> list[float]:
        if not self._api_key:
            raise EmbeddingUnavailableError("Gemini API key is not configured.")

        headers = {"x-goog-api-key": self._api_key, "Content-Type": "application/json"}
        # Pin outputDimensionality=768 so vectors always match note_search_index.embedding.
        body = {
            "model": "models/gemini-embedding-001",
            "content": {"parts": [{"text": text}]},
            "outputDimensionality": _EMBEDDING_DIMENSIONS,
        }

        response = await request_with_retry(
            send=lambda client: client.post(
                _GEMINI_EMBED_URL, headers=headers, json=body, timeout=15.0
            ),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=EmbeddingUnavailableError,
            unavailable_message="Embedding service is temporarily unavailable.",
        )

        try:
            payload = response.json()
        except ValueError as exc:
            raise EmbeddingUnavailableError("Embedding service returned invalid JSON.") from exc

        embedding = payload.get("embedding") if isinstance(payload, dict) else None
        values = embedding.get("values") if isinstance(embedding, dict) else None
        if not isinstance(values, list) or not all(isinstance(v, (int, float)) for v in values):
            raise EmbeddingUnavailableError("Embedding response is missing float values.")
        return [float(v) for v in values]


class OptionalApiReranker:
    """Thin REST adapter for Cohere or Jina Reranker APIs."""

    def __init__(
        self,
        *,
        provider: str,
        api_key: str,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 1,
        retry_delay_s: float = 0.0,
    ) -> None:
        self._provider = provider.strip().lower()
        self._api_key = api_key.strip()
        self._http_client = http_client
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
    ) -> Self | None:
        provider = settings.reranker_provider.strip().lower()
        if provider == "cohere" and settings.cohere_api_key.strip():
            return cls(
                provider="cohere",
                api_key=settings.cohere_api_key,
                http_client=http_client,
            )
        if provider == "jina" and settings.jina_api_key.strip():
            return cls(
                provider="jina",
                api_key=settings.jina_api_key,
                http_client=http_client,
            )
        return None

    async def rerank(
        self,
        *,
        query: str,
        documents: list[str],
        top_n: int,
    ) -> list[tuple[int, float]]:
        if not documents:
            return []
        if not self._api_key or self._provider not in {"cohere", "jina"}:
            raise RerankerUnavailableError("Reranker is not configured.")

        if self._provider == "cohere":
            url = _COHERE_RERANK_URL
            body: dict[str, Any] = {
                "model": "rerank-v3.5",
                "query": query,
                "documents": documents,
                "top_n": top_n,
            }
        else:
            url = _JINA_RERANK_URL
            body = {
                "model": "jina-reranker-v2-base-multilingual",
                "query": query,
                "documents": documents,
                "top_n": top_n,
            }

        headers = {"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"}
        response = await request_with_retry(
            send=lambda client: client.post(url, headers=headers, json=body, timeout=10.0),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=RerankerUnavailableError,
            unavailable_message="Reranker is temporarily unavailable.",
        )

        try:
            payload = response.json()
        except ValueError as exc:
            raise RerankerUnavailableError("Reranker returned invalid JSON.") from exc

        results = payload.get("results") if isinstance(payload, dict) else None
        if not isinstance(results, list):
            raise RerankerUnavailableError("Reranker response is missing results.")

        pairs: list[tuple[int, float]] = []
        for entry in results:
            if not isinstance(entry, dict):
                continue
            idx = entry.get("index")
            score = entry.get("relevance_score")
            if isinstance(idx, int) and isinstance(score, (int, float)):
                pairs.append((idx, float(score)))
        return sorted(pairs, key=lambda pair: pair[1], reverse=True)


@dataclass
class _NoteCandidate:
    note: SceneNote
    film: Film
    snippet: str
    quote: str | None
    start_ms: int | None
    score: float
    keyword_hit: bool
    vector_score: float


def _pick_best_quote(note: SceneNote, query_tokens: set[str]) -> tuple[str | None, int | None]:
    if not note.quotes_json:
        return None, None
    best_item = note.quotes_json[0]
    best_overlap = -1
    for item in note.quotes_json:
        overlap = len(_tokenize(str(item.get("quote") or "")) & query_tokens)
        if overlap > best_overlap:
            best_overlap = overlap
            best_item = item
    quote_text = str(best_item.get("quote") or "").strip() or None
    raw_start = best_item.get("start_ms")
    start_ms = int(raw_start) if isinstance(raw_start, int) else None
    return quote_text, start_ms


async def _rank_postgres_chunks(
    session: AsyncSession,
    *,
    clean_q: str,
    query_vec: list[float] | None,
    department: Department | None,
    budget_tier: BudgetTier | None,
    candidate_limit: int,
) -> tuple[list[str], list[str], dict[str, float]]:
    base_filters = [SceneNote.status == NoteStatus.PUBLISHED.value]
    if department is not None:
        base_filters.append(SceneNote.department == department.value)
    if budget_tier is not None:
        base_filters.append(Film.budget_tier == budget_tier.value)

    ts_query = func.plainto_tsquery("english", clean_q)
    kw_rank = func.ts_rank_cd(NoteSearchIndex.tsv, ts_query)
    kw_stmt = (
        select(NoteSearchIndex.id)
        .join(SceneNote, NoteSearchIndex.scene_note_id == SceneNote.id)
        .join(Film, SceneNote.film_id == Film.id)
        .where(*base_filters, NoteSearchIndex.tsv.op("@@")(ts_query))
        .order_by(kw_rank.desc())
        .limit(candidate_limit)
    )
    keyword_ids = list((await session.execute(kw_stmt)).scalars().all())

    vector_ids: list[str] = []
    vector_scores: dict[str, float] = {}
    if query_vec is not None:
        # Use pgvector's native `<=>` operator directly because EmbeddingType is a
        # TypeDecorator (for SQLite tests) and does not expose Vector.cosine_distance.
        vec_literal = literal(query_vec, type_=Vector(_EMBEDDING_DIMENSIONS))
        distance = NoteSearchIndex.embedding.op("<=>", return_type=Float())(vec_literal)
        vec_stmt = (
            select(NoteSearchIndex.id, (1.0 - distance).label("sim"))
            .join(SceneNote, NoteSearchIndex.scene_note_id == SceneNote.id)
            .join(Film, SceneNote.film_id == Film.id)
            .where(*base_filters, NoteSearchIndex.embedding.is_not(None))
            .order_by(distance.asc())
            .limit(candidate_limit)
        )
        for chunk_id, sim in (await session.execute(vec_stmt)).all():
            vector_ids.append(chunk_id)
            vector_scores[chunk_id] = float(sim) if sim is not None else 0.0

    return keyword_ids, vector_ids, vector_scores


async def hybrid_search(
    session: AsyncSession,
    embedder: EmbedderProtocol,
    q: str,
    *,
    reranker: RerankerProtocol | None = None,
    storage: object | None = None,
    department: Department | None = None,
    budget_tier: BudgetTier | None = None,
    limit: int = 10,
    # Calibrated on live Gemini 768-dim embeddings: unrelated queries score ~0.45-0.54
    # while relevant filmmaking queries score ~0.69-0.84.
    min_score: float = 0.62,
    rrf_k: int = 60,
) -> SearchResponse:
    """Run hybrid keyword + vector search with RRF, optional reranker, and honest refusal."""
    clean_q = q.strip()
    if not clean_q:
        return SearchResponse(query=q, results=[], message=NO_MATCHES_MESSAGE)

    query_tokens = _tokenize(clean_q)
    # AP degradation: if embedding fails (429/outage), still run keyword search.
    query_vec: list[float] | None = None
    try:
        query_vec = await embedder.embed(clean_q)
    except Exception:
        logger.warning("Embedder failed; falling back to keyword-only search.", exc_info=True)
        query_vec = None

    bind = session.get_bind()
    is_postgres = bind is not None and bind.dialect.name == "postgresql"
    candidate_limit = max(limit * 5, 30)

    if is_postgres:
        # Query GIN/HNSW indexes directly on Postgres so we never pull all embeddings into Python.
        keyword_ids, vector_ids, vector_scores = await _rank_postgres_chunks(
            session,
            clean_q=clean_q,
            query_vec=query_vec,
            department=department,
            budget_tier=budget_tier,
            candidate_limit=candidate_limit,
        )
        matched_ids = list(dict.fromkeys([*keyword_ids, *vector_ids]))
        if not matched_ids:
            return SearchResponse(query=q, results=[], message=NO_MATCHES_MESSAGE)

        pg_stmt = (
            select(NoteSearchIndex, SceneNote, Film)
            .join(SceneNote, NoteSearchIndex.scene_note_id == SceneNote.id)
            .join(Film, SceneNote.film_id == Film.id)
            .where(NoteSearchIndex.id.in_(matched_ids))
        )
        rows = (await session.execute(pg_stmt)).all()
        chunk_map: dict[str, tuple[NoteSearchIndex, SceneNote, Film]] = {
            chunk.id: (chunk, note, film) for chunk, note, film in rows
        }
    else:
        stmt = (
            select(NoteSearchIndex, SceneNote, Film)
            .join(SceneNote, NoteSearchIndex.scene_note_id == SceneNote.id)
            .join(Film, SceneNote.film_id == Film.id)
            .where(SceneNote.status == NoteStatus.PUBLISHED.value)
        )
        if department is not None:
            stmt = stmt.where(SceneNote.department == department.value)
        if budget_tier is not None:
            stmt = stmt.where(Film.budget_tier == budget_tier.value)

        rows = (await session.execute(stmt)).all()
        if not rows:
            return SearchResponse(query=q, results=[], message=NO_MATCHES_MESSAGE)

        chunk_map = {chunk.id: (chunk, note, film) for chunk, note, film in rows}

        # SQLite unit-test fallback: token-overlap keyword match + Python cosine similarity.
        kw_scored: list[tuple[str, int]] = []
        vec_scored: list[tuple[str, float]] = []
        vector_scores = {}

        for chunk, _note, _film in rows:
            overlap = len(_tokenize(chunk.content) & query_tokens)
            if overlap > 0:
                kw_scored.append((chunk.id, overlap))
            if query_vec is not None and chunk.embedding:
                sim = _cosine_similarity(query_vec, chunk.embedding)
                vector_scores[chunk.id] = sim
                vec_scored.append((chunk.id, sim))

        kw_scored.sort(key=lambda pair: pair[1], reverse=True)
        vec_scored.sort(key=lambda pair: pair[1], reverse=True)
        keyword_ids = [cid for cid, _ in kw_scored[:candidate_limit]]
        vector_ids = [cid for cid, _ in vec_scored[:candidate_limit]]

    # Gate honest refusal on actual keyword or cosine relevance (not raw RRF rank),
    # otherwise even an unrelated query gets rank #1 in the vector list.
    keyword_set = set(keyword_ids)
    relevant_vector_ids = [
        cid for cid in vector_ids if vector_scores.get(cid, 0.0) >= min_score
    ]
    if not keyword_ids and not relevant_vector_ids:
        return SearchResponse(query=q, results=[], message=NO_MATCHES_MESSAGE)

    fused = reciprocal_rank_fusion(keyword_ids, relevant_vector_ids, k=rrf_k)

    # Collapse multiple matching chunks down to one best entry per Scene Note.
    by_note: dict[str, _NoteCandidate] = {}
    for chunk_id, rrf_score in fused:
        chunk, note, film = chunk_map[chunk_id]
        vec_sim = vector_scores.get(chunk_id, 0.0)
        is_kw = chunk_id in keyword_set
        existing = by_note.get(note.id)
        if existing is None:
            quote_text, start_ms = _pick_best_quote(note, query_tokens)
            by_note[note.id] = _NoteCandidate(
                note=note,
                film=film,
                snippet=chunk.content,
                quote=quote_text,
                start_ms=start_ms,
                score=rrf_score,
                keyword_hit=is_kw,
                vector_score=vec_sim,
            )
        else:
            existing.keyword_hit = existing.keyword_hit or is_kw
            existing.vector_score = max(existing.vector_score, vec_sim)

    candidates = sorted(by_note.values(), key=lambda c: c.score, reverse=True)

    # Optional external reranker: fall back silently to RRF order on any error/429.
    if reranker is not None and len(candidates) > 1:
        docs = [f"{c.note.title}\n{c.snippet}\n{c.note.fix}" for c in candidates]
        try:
            reranked = await reranker.rerank(query=clean_q, documents=docs, top_n=limit)
            reordered: list[_NoteCandidate] = []
            for idx, r_score in reranked:
                if 0 <= idx < len(candidates):
                    cand = candidates[idx]
                    cand.score = r_score
                    reordered.append(cand)
            if reordered:
                candidates = reordered
        except Exception:
            logger.warning("Reranker failed; keeping RRF order.", exc_info=True)

    results: list[SearchResultItem] = []
    for c in candidates[:limit]:
        cover_url, cover_is_poster = resolve_note_cover(
            c.note.media_json,
            c.film.poster_url,
            storage,
            source_url=c.note.source_url,
            source_embed_url=c.film.source_embed_url,
            backdrop_url=c.film.backdrop_url,
        )
        results.append(
            SearchResultItem(
                scene_note_id=c.note.id,
                slug=c.note.slug,
                title=c.note.title,
                department=Department(c.note.department),
                film_title=c.film.title,
                film_year=c.film.year,
                budget_tier=BudgetTier(c.film.budget_tier),
                snippet=c.snippet,
                quote=c.quote,
                start_ms=c.start_ms,
                score=round(c.score, 6),
                cover_url=cover_url,
                poster_url=c.film.poster_url,
                cover_is_poster=cover_is_poster,
            )
        )
    return SearchResponse(query=q, results=results, message=None)
