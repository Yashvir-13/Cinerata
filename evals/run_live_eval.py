"""Read-only live evaluation against Supabase Postgres (pgvector + Gemini + optional reranker)."""

import asyncio
import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[1]
_BACKEND_DIR = _REPO_ROOT / "backend"
for path in (str(_REPO_ROOT), str(_BACKEND_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

import httpx  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db.models import SceneNote  # noqa: E402
from app.db.session import get_session_factory  # noqa: E402
from app.domain.enums import NoteStatus  # noqa: E402
from app.domain.schemas import QuoteItem  # noqa: E402
from app.services.quote_verifier import verify_quotes  # noqa: E402
from app.services.search import (  # noqa: E402
    GeminiEmbedder,
    OptionalApiReranker,
    hybrid_search,
)
from evals.metrics import (  # noqa: E402
    mean_reciprocal_rank,
    quote_verification_rate,
    recall_at_k,
    refusal_accuracy,
)

# Grounded queries mapped to exact titles of the 8 verified published Scene Notes.
_LIVE_QUERIES: list[tuple[str, list[str], bool]] = [
    (
        "indirect sunlight hallway light wells LED",
        ["Lighting a 150-Foot Palace Hallway Through Indirect Light Wells"],
        False,
    ),
    (
        "remove blue from clear desert sky LUT",
        ["Pulling Blue Out of Clear Desert Skies With a Pre-Set LUT"],
        False,
    ),
    (
        "cochlear implant hearing loss sound edit",
        ["Testing Cochlear Implant Noise Inside an 8-Track Picture Edit"],
        False,
    ),
    (
        "sharp shadows back wall distant 10K lamp",
        ["Sharpening Back-Wall Shadows With a Distant 10K or T12"],
        False,
    ),
    (
        "handheld reference cameras capture actor performance",
        ["Using 12 to 16 Handheld Reference Cameras to Lock Performances First"],
        False,
    ),
    (
        "grey grid cloth control bounce stage set",
        ["Using Grey Grid Cloths to Stop Excess Bounce on High Stage Sets"],
        False,
    ),
    (
        "replace bleak gray fog with warm sunset light",
        ["Trading Gray Fog for Sunset Light on a Bleak Opening Scene"],
        False,
    ),
    (
        "handheld camera versus dolly transition between worlds",
        ["Switching From Handheld Realism to Dolly Moves Between Story Worlds"],
        False,
    ),
    # Unanswerable refusal probes (must return 0 results honestly).
    ("quantum blockchain submarine choreography", [], True),
    ("recipe for sourdough pizza crust fermentation", [], True),
    ("kubernetes ingress TLS certificate renewal", [], True),
    ("best tax deductions for cryptocurrency staking", [], True),
]


async def main() -> None:
    settings = get_settings()
    session_factory = get_session_factory()

    async with httpx.AsyncClient() as http_client:
        embedder = GeminiEmbedder.from_settings(settings, http_client=http_client)
        reranker = OptionalApiReranker.from_settings(settings, http_client=http_client)
        reranker_active = reranker is not None

        async with session_factory() as session:
            notes = (
                await session.execute(
                    select(SceneNote).where(SceneNote.status == NoteStatus.PUBLISHED.value)
                )
            ).scalars().all()

            id_to_title = {n.id: n.title for n in notes}
            verified_flags: list[bool] = []
            for note in notes:
                if not note.quotes_json:
                    continue
                quotes = [QuoteItem.model_validate(q) for q in note.quotes_json]
                checked, _ = verify_quotes(quotes, note.raw_transcript)
                verified_flags.extend(q.verified for q in checked)

            recalls: list[float] = []
            mrr_runs: list[tuple[list[str], list[str]]] = []
            refusals: list[tuple[bool, bool]] = []

            for query, expected_titles, should_refuse in _LIVE_QUERIES:
                resp = await hybrid_search(
                    session,
                    embedder,
                    query,
                    reranker=reranker,
                    limit=5,
                )
                returned_titles = [id_to_title.get(r.scene_note_id, r.title) for r in resp.results]
                did_refuse = len(resp.results) == 0
                refusals.append((should_refuse, did_refuse))
                if not should_refuse:
                    r3 = recall_at_k(expected_titles, returned_titles, k=3)
                    recalls.append(r3)
                    mrr_runs.append((expected_titles, returned_titles))
                    status = "HIT" if r3 == 1.0 else "MISS"
                    print(f"  [{status}] {query!r} -> {returned_titles[:3]}")
                else:
                    status = "REFUSED" if did_refuse else f"FALSE_POS({returned_titles[:2]})"
                    print(f"  [{status}] {query!r}")

    q_rate = quote_verification_rate(verified_flags)
    print("\nLive Supabase Hybrid Evaluation:")
    print(f"  Published notes:         {len(notes)}")
    print(f"  Reranker configured:     {'yes' if reranker_active else 'no'}")
    print(f"  Queries checked:         {len(_LIVE_QUERIES)}")
    print(f"  Recall@3:                {sum(recalls) / len(recalls):.2%}")
    print(f"  MRR:                     {mean_reciprocal_rank(mrr_runs):.4f}")
    print(f"  Refusal accuracy:        {refusal_accuracy(refusals):.2%}")
    print(f"  Quotes checked:          {len(verified_flags)}")
    print(f"  Quote verification rate: {q_rate:.2%}")


if __name__ == "__main__":
    asyncio.run(main())
