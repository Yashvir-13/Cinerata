"""Tests for RRF fusion, chunk building, embedder, reranker, and hybrid problem search."""

import json
from collections.abc import AsyncIterator

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.models import Base
from app.db.repositories import create_scene_note, publish_scene_note, upsert_canonical_film
from app.domain.enums import BudgetTier, ChunkKind, Department, NoteStatus, SourceType
from app.domain.schemas import DraftNotePayload, FilmInput, QuoteItem
from app.services.search import (
    NO_MATCHES_MESSAGE,
    EmbeddingUnavailableError,
    GeminiEmbedder,
    OptionalApiReranker,
    RerankerUnavailableError,
    build_index_chunks,
    hybrid_search,
    reciprocal_rank_fusion,
)


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session

    await engine.dispose()


class _MapEmbedder:
    def __init__(self, vectors: dict[str, list[float]], error: Exception | None = None) -> None:
        self._vectors = vectors
        self._error = error

    async def embed(self, text: str) -> list[float]:
        if self._error is not None:
            raise self._error
        return self._vectors.get(text, [0.0, 0.0, 0.0])


class _FakeReranker:
    def __init__(
        self,
        scores: list[tuple[int, float]] | None = None,
        error: Exception | None = None,
    ) -> None:
        self.called = False
        self._scores = scores or []
        self._error = error

    async def rerank(
        self,
        *,
        query: str,
        documents: list[str],
        top_n: int,
    ) -> list[tuple[int, float]]:
        self.called = True
        if self._error is not None:
            raise self._error
        return self._scores[:top_n]


async def _seed_published_note(
    session: AsyncSession,
    *,
    film_title: str,
    budget_tier: BudgetTier,
    title: str,
    department: Department,
    problem: str,
    fix: str,
    quote: str,
    start_ms: int,
    embedding: list[float],
) -> str:
    film = await upsert_canonical_film(
        session,
        FilmInput(title=film_title, year=2024, budget_tier=budget_tier),
    )
    draft = DraftNotePayload(
        title=title,
        department=department,
        problem=problem,
        failed_attempt="We tried the obvious setup first and it failed.",
        fix=fix,
        lesson="Test the simple practical fix before renting more gear.",
        tags=["practical"],
        quotes=[QuoteItem(quote=quote, start_ms=start_ms, verified=True)],
    )
    note = await create_scene_note(
        session,
        film_id=film.id,
        draft=draft,
        raw_transcript=quote,
        source_type=SourceType.TEXT,
        source_url="https://example.com/talk",
        media=[],
    )
    chunks = build_index_chunks(note)
    for chunk in chunks:
        chunk["embedding"] = embedding
    await publish_scene_note(session, note_id=note.id, approved_payload=draft, chunks=chunks)
    await session.commit()
    return note.id


class TestReciprocalRankFusion:
    def test_ranks_overlap_hit_above_single_list_hits(self) -> None:
        ranked = reciprocal_rank_fusion(
            keyword_ids=["only-kw", "both"],
            vector_ids=["only-vec", "both"],
            k=60,
        )
        assert ranked[0][0] == "both"
        assert ranked[0][1] == pytest.approx(2 / 62)
        assert {item_id for item_id, _ in ranked[1:]} == {"only-kw", "only-vec"}

    def test_handles_empty_lists_and_duplicate_ids(self) -> None:
        ranked = reciprocal_rank_fusion(
            keyword_ids=["a", "a", "b"],
            vector_ids=[],
            k=60,
        )
        assert ranked[0][0] == "a"
        assert ranked[0][1] == pytest.approx(1 / 61)
        assert ranked[1][0] == "b"


class TestBuildIndexChunks:
    async def test_builds_four_sections_plus_timestamped_quotes(
        self, db_session: AsyncSession
    ) -> None:
        film = await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        note = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=DraftNotePayload(
                title="One lamp room",
                department=Department.LIGHTING,
                problem="Flat night room.",
                failed_attempt="Overhead LED killed shadows.",
                fix="One practical tungsten lamp.",
                lesson="One motivated source beats fill.",
                quotes=[
                    QuoteItem(quote="We used one tungsten lamp.", start_ms=92_000, verified=True)
                ],
            ),
            raw_transcript="We used one tungsten lamp.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
        )
        chunks = build_index_chunks(note)
        kinds = [c["chunk_kind"] for c in chunks]
        assert kinds == [
            ChunkKind.PROBLEM.value,
            ChunkKind.FAILED_ATTEMPT.value,
            ChunkKind.FIX.value,
            ChunkKind.LESSON.value,
            ChunkKind.QUOTE.value,
        ]
        assert chunks[-1]["start_ms"] == 92_000


class TestGeminiEmbedder:
    async def test_requests_768_dimensions_with_header_key(self) -> None:
        seen_request: httpx.Request | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(200, json={"embedding": {"values": [0.1, 0.2, 0.3]}})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            embedder = GeminiEmbedder(api_key="gem-secret", http_client=client)
            vec = await embedder.embed("dialogue echoes in an empty room")

        assert seen_request is not None
        assert seen_request.headers["x-goog-api-key"] == "gem-secret"
        assert "gem-secret" not in str(seen_request.url)
        body = json.loads(seen_request.content.decode("utf-8"))
        assert body["outputDimensionality"] == 768
        assert vec == [0.1, 0.2, 0.3]

    async def test_raises_unavailable_on_missing_key_or_429(self) -> None:
        missing = GeminiEmbedder(api_key="")
        with pytest.raises(EmbeddingUnavailableError):
            await missing.embed("hello")

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(429, json={"error": "rate limit"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            embedder = GeminiEmbedder(api_key="gem-secret", http_client=client, max_retries=1)
            with pytest.raises(EmbeddingUnavailableError):
                await embedder.embed("hello")


class TestOptionalApiReranker:
    async def test_cohere_rerank_returns_index_score_pairs(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.headers["Authorization"] == "Bearer cohere-secret"
            return httpx.Response(
                200,
                json={"results": [{"index": 1, "relevance_score": 0.91}]},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            reranker = OptionalApiReranker(
                provider="cohere",
                api_key="cohere-secret",
                http_client=client,
            )
            ranked = await reranker.rerank(query="echo", documents=["a", "b"], top_n=1)

        assert ranked == [(1, 0.91)]

    async def test_jina_rerank_exhausts_retries_on_429(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"error": "quota"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            reranker = OptionalApiReranker(
                provider="jina",
                api_key="jina-secret",
                http_client=client,
                max_retries=1,
            )
            with pytest.raises(RerankerUnavailableError):
                await reranker.rerank(query="echo", documents=["a"], top_n=1)

        assert attempts == 2


class TestHybridSearch:
    async def test_returns_best_matching_note_with_quote_and_timestamp(
        self, db_session: AsyncSession
    ) -> None:
        echo_id = await _seed_published_note(
            db_session,
            film_title="Empty Hall",
            budget_tier=BudgetTier.NO_BUDGET,
            title="Stopping room echo",
            department=Department.SOUND,
            problem="Dialogue echoed loudly inside an empty concrete room.",
            fix="We taped moving blankets just outside the frame line.",
            quote="Blankets off-camera killed half the echo immediately.",
            start_ms=134_000,
            embedding=[1.0, 0.0, 0.0],
        )
        await _seed_published_note(
            db_session,
            film_title="Night Drive",
            budget_tier=BudgetTier.LOW,
            title="One lamp car scene",
            department=Department.LIGHTING,
            problem="Car interior looked flat at night.",
            fix="Used one dimmed tungsten bulb on the dashboard.",
            quote="One warm bulb felt like real streetlight.",
            start_ms=45_000,
            embedding=[0.0, 1.0, 0.0],
        )
        # Draft note must never leak into search results.
        film = await upsert_canonical_film(
            db_session, FilmInput(title="Secret Draft", year=2024, budget_tier=BudgetTier.LOW)
        )
        await create_scene_note(
            db_session,
            film_id=film.id,
            draft=DraftNotePayload(
                title="Unpublished echo note",
                department=Department.SOUND,
                problem="Dialogue echoed everywhere.",
                failed_attempt="Nothing.",
                fix="Waiting for approval.",
                lesson="Do not show drafts.",
            ),
            raw_transcript="Dialogue echoed.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
            status=NoteStatus.DRAFT,
        )
        await db_session.commit()

        embedder = _MapEmbedder({"dialogue echoes in empty room": [0.95, 0.05, 0.0]})
        response = await hybrid_search(
            db_session,
            embedder,
            "dialogue echoes in empty room",
            department=Department.SOUND,
        )

        assert response.message is None
        assert [r.scene_note_id for r in response.results] == [echo_id]
        assert response.results[0].quote == "Blankets off-camera killed half the echo immediately."
        assert response.results[0].start_ms == 134_000

    async def test_applies_reranker_and_falls_back_to_rrf_on_error(
        self, db_session: AsyncSession
    ) -> None:
        first_id = await _seed_published_note(
            db_session,
            film_title="Film A",
            budget_tier=BudgetTier.LOW,
            title="Night lamp setup A",
            department=Department.LIGHTING,
            problem="Night scene needed one lamp.",
            fix="Dimmed practical bulb.",
            quote="One bulb worked.",
            start_ms=10_000,
            embedding=[0.9, 0.1, 0.0],
        )
        second_id = await _seed_published_note(
            db_session,
            film_title="Film B",
            budget_tier=BudgetTier.LOW,
            title="Night lamp setup B",
            department=Department.LIGHTING,
            problem="Night room looked harsh.",
            fix="Put wax paper over one lamp.",
            quote="Wax paper softened the lamp.",
            start_ms=20_000,
            embedding=[0.85, 0.15, 0.0],
        )

        embedder = _MapEmbedder({"night one lamp": [0.92, 0.08, 0.0]})

        good_reranker = _FakeReranker(scores=[(1, 0.99), (0, 0.42)])
        reranked = await hybrid_search(
            db_session, embedder, "night one lamp", reranker=good_reranker
        )
        assert good_reranker.called is True
        assert [r.scene_note_id for r in reranked.results] == [second_id, first_id]

        broken_reranker = _FakeReranker(error=RerankerUnavailableError("HTTP 429"))
        fallback = await hybrid_search(
            db_session, embedder, "night one lamp", reranker=broken_reranker
        )
        assert broken_reranker.called is True
        assert fallback.message is None
        assert {r.scene_note_id for r in fallback.results} == {first_id, second_id}
        assert fallback.results[0].scene_note_id == first_id

    async def test_honest_refusal_when_query_below_min_score(
        self, db_session: AsyncSession
    ) -> None:
        await _seed_published_note(
            db_session,
            film_title="Empty Hall",
            budget_tier=BudgetTier.NO_BUDGET,
            title="Stopping room echo",
            department=Department.SOUND,
            problem="Dialogue echoed loudly inside an empty concrete room.",
            fix="Moving blankets just outside the frame line.",
            quote="Blankets killed the echo.",
            start_ms=134_000,
            embedding=[1.0, 0.0, 0.0],
        )

        embedder = _MapEmbedder({"sourdough bread recipe": [0.0, 0.0, 1.0]})
        response = await hybrid_search(
            db_session,
            embedder,
            "sourdough bread recipe",
            min_score=0.35,
        )

        assert response.results == []
        assert response.message == NO_MATCHES_MESSAGE

    async def test_falls_back_to_keyword_search_when_embedder_fails(
        self, db_session: AsyncSession
    ) -> None:
        note_id = await _seed_published_note(
            db_session,
            film_title="Empty Hall",
            budget_tier=BudgetTier.NO_BUDGET,
            title="Stopping room echo",
            department=Department.SOUND,
            problem="Dialogue echoed loudly inside an empty concrete room.",
            fix="Moving blankets just outside the frame line.",
            quote="Blankets killed the echo.",
            start_ms=134_000,
            embedding=[1.0, 0.0, 0.0],
        )
        broken_embedder = _MapEmbedder({}, error=EmbeddingUnavailableError("HTTP 429"))
        response = await hybrid_search(db_session, broken_embedder, "concrete room blankets")

        assert response.message is None
        assert [r.scene_note_id for r in response.results] == [note_id]

    async def test_blank_query_returns_honest_empty_state(self, db_session: AsyncSession) -> None:
        response = await hybrid_search(db_session, _MapEmbedder({}), "   ")
        assert response.results == []
        assert response.message == NO_MATCHES_MESSAGE

    async def test_postgres_vector_operator_compiles_cleanly(self) -> None:
        # Regression test: EmbeddingType is a TypeDecorator, so we must emit `<=>` directly
        # instead of calling `.cosine_distance(...)` (which fails at runtime on Postgres).
        from pgvector.sqlalchemy import Vector
        from sqlalchemy import Float, literal, select
        from sqlalchemy.dialects import postgresql

        from app.db.models import NoteSearchIndex

        vec_lit = literal([0.1] * 768, type_=Vector(768))
        distance = NoteSearchIndex.embedding.op("<=>", return_type=Float())(vec_lit)
        stmt = select(NoteSearchIndex.id, (1.0 - distance).label("sim")).order_by(distance.asc())
        sql = str(stmt.compile(dialect=postgresql.dialect()))  # type: ignore[no-untyped-call]
        assert "<=>" in sql
