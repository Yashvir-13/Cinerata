"""Offline benchmark runner for quote verification and hybrid search metrics."""

import asyncio
import json
import sys
from pathlib import Path
from typing import Any

_REPO_ROOT = Path(__file__).resolve().parents[1]
_BACKEND_DIR = _REPO_ROOT / "backend"
for path in (str(_REPO_ROOT), str(_BACKEND_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine  # noqa: E402

from app.db.models import Base  # noqa: E402
from app.db.repositories import (  # noqa: E402
    create_scene_note,
    publish_scene_note,
    upsert_canonical_film,
)
from app.domain.enums import BudgetTier, Department, SourceType  # noqa: E402
from app.domain.schemas import DraftNotePayload, FilmInput, QuoteItem  # noqa: E402
from app.services.quote_verifier import verify_quotes  # noqa: E402
from app.services.search import build_index_chunks, hybrid_search  # noqa: E402
from evals.metrics import (  # noqa: E402
    mean_reciprocal_rank,
    quote_verification_rate,
    recall_at_k,
    refusal_accuracy,
)


class _NullEmbedder:
    """Offline keyword-only mode so local evals run with $0 and zero API keys."""

    async def embed(self, text: str) -> list[float]:
        return []


def run_quote_eval(fixtures_dir: Path) -> dict[str, float | int]:
    transcripts: list[dict[str, Any]] = json.loads(
        (fixtures_dir / "transcripts.json").read_text(encoding="utf-8")
    )
    verified_flags: list[bool] = []
    exact_agreement = 0
    total = 0

    for item in transcripts:
        quotes = [
            QuoteItem(quote=q["quote"], start_ms=q["start_ms"])
            for q in item["quotes"]
        ]
        checked, _ = verify_quotes(quotes, item["raw_transcript"])
        for result, raw_q in zip(checked, item["quotes"], strict=True):
            total += 1
            verified_flags.append(result.verified)
            if result.verified == bool(raw_q["expected_verified"]):
                exact_agreement += 1

    return {
        "total_quotes": total,
        "quote_verification_rate": quote_verification_rate(verified_flags),
        "verifier_accuracy": exact_agreement / total if total else 0.0,
    }


async def run_search_eval(fixtures_dir: Path) -> dict[str, float | int]:
    payload: dict[str, Any] = json.loads(
        (fixtures_dir / "search_queries.json").read_text(encoding="utf-8")
    )
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, expire_on_commit=False)
    id_to_key: dict[str, str] = {}
    async with factory() as session:
        for entry in payload["corpus"]:
            film = await upsert_canonical_film(
                session,
                FilmInput(
                    title=entry["title"],
                    year=2024,
                    budget_tier=BudgetTier(entry["budget_tier"]),
                ),
            )
            draft = DraftNotePayload(
                title=entry["title"],
                department=Department(entry["department"]),
                problem=entry["problem"],
                failed_attempt=entry["failed_attempt"],
                fix=entry["fix"],
                lesson=entry["lesson"],
                quotes=[
                    QuoteItem(quote=entry["quote"], start_ms=entry["start_ms"], verified=True)
                ],
            )
            note = await create_scene_note(
                session,
                film_id=film.id,
                draft=draft,
                raw_transcript=entry["quote"],
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
            )
            chunks = build_index_chunks(note)
            await publish_scene_note(session, note_id=note.id, approved_payload=draft, chunks=chunks)
            id_to_key[note.id] = entry["key"]
        await session.commit()

        embedder = _NullEmbedder()
        recalls: list[float] = []
        mrr_runs: list[tuple[list[str], list[str]]] = []
        refusals: list[tuple[bool, bool]] = []

        for q_case in payload["queries"]:
            resp = await hybrid_search(session, embedder, q_case["query"], limit=5)
            returned_keys = [id_to_key[item.scene_note_id] for item in resp.results]
            expected_keys: list[str] = list(q_case["expected_keys"])
            should_refuse = bool(q_case["should_refuse"])
            did_refuse = len(resp.results) == 0

            refusals.append((should_refuse, did_refuse))
            if not should_refuse:
                recalls.append(recall_at_k(expected_keys, returned_keys, k=3))
                mrr_runs.append((expected_keys, returned_keys))

    await engine.dispose()
    return {
        "total_queries": len(payload["queries"]),
        "recall_at_3": sum(recalls) / len(recalls) if recalls else 0.0,
        "mrr": mean_reciprocal_rank(mrr_runs),
        "refusal_accuracy": refusal_accuracy(refusals),
    }


async def main() -> None:
    fixtures_dir = Path(__file__).resolve().parent / "fixtures"
    quote_stats = run_quote_eval(fixtures_dir)
    search_stats = await run_search_eval(fixtures_dir)
    print("Offline fixture evaluation (keyword-only mode; live embeddings TBD):")
    print(f"  Quotes checked:          {quote_stats['total_quotes']}")
    print(f"  Quote verification rate: {quote_stats['quote_verification_rate']:.2%}")
    print(f"  Verifier label accuracy: {quote_stats['verifier_accuracy']:.2%}")
    print(f"  Search queries checked:  {search_stats['total_queries']}")
    print(f"  Recall@3:                {search_stats['recall_at_3']:.2%}")
    print(f"  MRR:                     {search_stats['mrr']:.4f}")
    print(f"  Refusal accuracy:        {search_stats['refusal_accuracy']:.2%}")


if __name__ == "__main__":
    asyncio.run(main())
