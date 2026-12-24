"""Tests for canonical database models and async repositories."""

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.models import Base, FilmCredit, NoteSearchIndex
from app.db.repositories import (
    create_scene_note,
    list_published_notes,
    normalize_name,
    publish_scene_note,
    upsert_canonical_film,
    upsert_canonical_person,
    upsert_film_credits,
)
from app.domain.enums import (
    BudgetTier,
    ChunkKind,
    ContributorKind,
    CreditRole,
    Department,
    NoteStatus,
    SourceType,
)
from app.domain.schemas import CreditInput, DraftNotePayload, FilmInput, QuoteItem


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session

    await engine.dispose()


def _sample_draft(title: str = "One-lamp stairwell scene") -> DraftNotePayload:
    return DraftNotePayload(
        title=title,
        department=Department.LIGHTING,
        problem="Stairwell was too dark for a wide shot.",
        failed_attempt="Bouncing a flat LED killed the shadows.",
        fix="Placed one practical bulb on the second landing.",
        lesson="Start with one motivated source before adding fill.",
        tags=["one-lamp", "night"],
        quotes=[
            QuoteItem(
                quote="Start with one motivated source.",
                start_ms=134_000,
                end_ms=140_000,
                verified=True,
            )
        ],
    )


class TestNormalizeName:
    def test_normalizes_case_whitespace_and_punctuation(self) -> None:
        assert normalize_name("  Harbor  Line! ") == "harbor line"
        assert normalize_name("C. Nolan") == "c nolan"


class TestCanonicalUpserts:
    async def test_upsert_canonical_film_reuses_row_by_tmdb_id(
        self, db_session: AsyncSession
    ) -> None:
        first = await upsert_canonical_film(
            db_session,
            FilmInput(
                title="In the Mood for Love",
                year=2000,
                tmdb_id=843,
                budget_tier=BudgetTier.INDIE,
            ),
        )
        second = await upsert_canonical_film(
            db_session,
            FilmInput(
                title="In the Mood for Love (Restored)",
                year=2000,
                tmdb_id=843,
                poster_url="https://image.tmdb.org/t/p/w500/example.jpg",
                budget_tier=BudgetTier.INDIE,
            ),
        )
        await db_session.commit()

        assert first.id == second.id
        assert second.poster_url == "https://image.tmdb.org/t/p/w500/example.jpg"

    async def test_upsert_canonical_film_deduplicates_unlisted_by_normalized_title_and_year(
        self, db_session: AsyncSession
    ) -> None:
        first = await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        second = await upsert_canonical_film(
            db_session,
            FilmInput(title="  harbor line  ", year=2024, budget_tier=BudgetTier.LOW),
        )
        await db_session.commit()

        assert first.id == second.id

    async def test_upsert_canonical_person_deduplicates_unlisted_and_tmdb(
        self, db_session: AsyncSession
    ) -> None:
        unlisted_a = await upsert_canonical_person(db_session, "Chris Nolan", None, None)
        unlisted_b = await upsert_canonical_person(db_session, "  chris nolan ", None, None)
        assert unlisted_a.id == unlisted_b.id

        tmdb_a = await upsert_canonical_person(db_session, "Christopher Nolan", 525, None)
        tmdb_b = await upsert_canonical_person(
            db_session,
            "C. Nolan",
            525,
            "https://image.tmdb.org/t/p/w185/nolan.jpg",
        )
        await db_session.commit()

        assert tmdb_a.id == tmdb_b.id
        assert tmdb_a.id != unlisted_a.id
        assert tmdb_b.profile_url == "https://image.tmdb.org/t/p/w185/nolan.jpg"

    async def test_upsert_film_credits_does_not_duplicate_same_credit(
        self, db_session: AsyncSession
    ) -> None:
        film = await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        credits = [
            CreditInput(name="Priya Nair", role=CreditRole.DIRECTOR, job_title="Director"),
            CreditInput(name="Priya Nair", role=CreditRole.DIRECTOR, job_title="Director"),
            CreditInput(name="Anil Rao", role=CreditRole.LIGHTING, job_title="Gaffer"),
            CreditInput(name="Anil Rao", role=CreditRole.LIGHTING, job_title="Best Boy Electric"),
            CreditInput(name="Sam Lee", role=CreditRole.CAST, character_name="Mina"),
            CreditInput(name="Sam Lee", role=CreditRole.CAST, character_name="Mina"),
        ]
        await upsert_film_credits(db_session, film.id, credits)
        await db_session.commit()

        rows = (
            await db_session.execute(select(FilmCredit).where(FilmCredit.film_id == film.id))
        ).scalars().all()
        assert len(rows) == 4
        assert {r.job_title for r in rows if r.role == CreditRole.LIGHTING.value} == {
            "Gaffer",
            "Best Boy Electric",
        }


class TestSceneNoteLifecycle:
    async def test_publish_scene_note_sets_status_replaces_chunks_and_unique_slugs(
        self, db_session: AsyncSession
    ) -> None:
        film = await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        note_one = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=_sample_draft("One-lamp stairwell scene"),
            raw_transcript="Start with one motivated source before adding fill.",
            source_type=SourceType.TEXT,
            source_url="https://example.com/interview",
            media=[],
        )
        note_two = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=_sample_draft("One-lamp stairwell scene"),
            raw_transcript="Another interview on the same topic.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
        )
        await db_session.commit()

        assert note_one.status == NoteStatus.DRAFT.value
        assert note_one.slug != note_two.slug

        chunks_v1: list[dict[str, object]] = [
            {
                "chunk_kind": ChunkKind.PROBLEM.value,
                "content": "Stairwell was too dark for a wide shot.",
                "start_ms": None,
                "embedding": [0.1, 0.2, 0.3],
            }
        ]
        published = await publish_scene_note(
            db_session,
            note_id=note_one.id,
            approved_payload=_sample_draft("One-lamp stairwell scene"),
            chunks=chunks_v1,
        )
        await db_session.commit()

        assert published.status == NoteStatus.PUBLISHED.value
        assert published.published_at is not None

        chunks_v2: list[dict[str, object]] = [
            {
                "chunk_kind": ChunkKind.FIX.value,
                "content": "Placed one practical bulb on the second landing.",
                "start_ms": None,
                "embedding": [0.4, 0.5, 0.6],
            },
            {
                "chunk_kind": ChunkKind.QUOTE.value,
                "content": "Start with one motivated source.",
                "start_ms": 134_000,
                "embedding": [0.7, 0.8, 0.9],
            },
        ]
        await publish_scene_note(
            db_session,
            note_id=note_one.id,
            approved_payload=_sample_draft("One-lamp stairwell scene"),
            chunks=chunks_v2,
        )
        await db_session.commit()

        index_rows = (
            await db_session.execute(
                select(NoteSearchIndex).where(NoteSearchIndex.scene_note_id == note_one.id)
            )
        ).scalars().all()
        assert len(index_rows) == 2

        listed = await list_published_notes(db_session, department=Department.LIGHTING)
        assert [row.id for row in listed] == [note_one.id]

    async def test_create_scene_note_persists_contributor_provenance_safely(
        self, db_session: AsyncSession
    ) -> None:
        film = await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        # Defaults to community and unverified.
        default_note = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=_sample_draft("Default provenance"),
            raw_transcript="Transcript.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
        )
        # Self-claimed filmmaker stays unverified until a curator confirms identity.
        claimed_note = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=_sample_draft("Claimed filmmaker"),
            raw_transcript="Transcript.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
            submitted_by_kind=ContributorKind.FILMMAKER,
            submitted_by_name="Priya Nair",
        )
        editorial_note = await create_scene_note(
            db_session,
            film_id=film.id,
            draft=_sample_draft("Editorial note"),
            raw_transcript="Transcript.",
            source_type=SourceType.URL,
            source_url="https://example.com/qa",
            media=[],
            submitted_by_kind=ContributorKind.EDITORIAL,
            submitted_by_name="Cinerata",
            contributor_verified=True,
        )
        await db_session.commit()

        assert default_note.submitted_by_kind == ContributorKind.COMMUNITY.value
        assert default_note.submitted_by_name is None
        assert default_note.contributor_verified is False

        assert claimed_note.submitted_by_kind == ContributorKind.FILMMAKER.value
        assert claimed_note.submitted_by_name == "Priya Nair"
        assert claimed_note.contributor_verified is False

        assert editorial_note.submitted_by_kind == ContributorKind.EDITORIAL.value
        assert editorial_note.submitted_by_name == "Cinerata"
        assert editorial_note.contributor_verified is True
