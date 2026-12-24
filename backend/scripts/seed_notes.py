"""Idempotent seed script loading starter breakdowns from evals/seed_data.json."""

import asyncio
import json
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import SceneNote
from app.db.repositories import (
    create_scene_note,
    publish_scene_note,
    upsert_canonical_film,
    upsert_film_credits,
)
from app.db.session import get_session_factory
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.film import FilmInput
from app.domain.schemas.note import DraftNotePayload
from app.domain.schemas.quote import QuoteItem
from app.services.search import build_index_chunks


async def seed_from_entries(
    session: AsyncSession,
    entries: Sequence[dict[str, Any]],
) -> int:
    """Insert missing Scene Notes from seed entries without creating duplicates."""
    inserted = 0
    for entry in entries:
        film = await upsert_canonical_film(session, FilmInput.model_validate(entry["film"]))
        credits = [CreditInput.model_validate(c) for c in entry.get("credits", [])]
        if credits:
            await upsert_film_credits(session, film.id, credits)

        title = str(entry["title"])
        # Idempotency check: skip if this film already has a Scene Note with the exact same title.
        existing = (
            await session.execute(
                select(SceneNote).where(SceneNote.film_id == film.id, SceneNote.title == title)
            )
        ).scalar_one_or_none()
        if existing is not None:
            continue

        quotes = [QuoteItem.model_validate(q) for q in entry.get("quotes", [])]
        draft = DraftNotePayload(
            title=title,
            department=Department(entry["department"]),
            problem=str(entry["problem"]),
            failed_attempt=str(entry["failed_attempt"]),
            fix=str(entry["fix"]),
            lesson=str(entry["lesson"]),
            tags=list(entry.get("tags", [])),
            quotes=quotes,
        )
        desired_status = NoteStatus(entry.get("status", NoteStatus.DRAFT.value))
        note = await create_scene_note(
            session,
            film_id=film.id,
            draft=draft,
            raw_transcript=str(entry.get("raw_transcript", "")),
            source_type=SourceType(entry.get("source_type", SourceType.URL.value)),
            source_url=entry.get("source_url"),
            media=[],
            status=NoteStatus.DRAFT,
            submitted_by_kind=ContributorKind(
                entry.get("submitted_by_kind", ContributorKind.EDITORIAL.value)
            ),
            submitted_by_name=entry.get("submitted_by_name", "Cinerata"),
            # Editorial starters stay unverified unless explicitly marked verified in seed JSON.
            contributor_verified=bool(entry.get("contributor_verified", False)),
        )
        if desired_status == NoteStatus.PUBLISHED:
            chunks = build_index_chunks(note)
            await publish_scene_note(
                session, note_id=note.id, approved_payload=draft, chunks=chunks
            )
        inserted += 1

    return inserted


async def main() -> None:
    seed_path = Path(__file__).resolve().parents[2] / "evals" / "seed_data.json"
    entries: list[dict[str, Any]] = json.loads(seed_path.read_text(encoding="utf-8"))
    factory = get_session_factory()
    async with factory() as session:
        count = await seed_from_entries(session, entries)
        await session.commit()
    print(f"Seeded {count} new Scene Note(s) from {seed_path.name}.")


if __name__ == "__main__":
    asyncio.run(main())
