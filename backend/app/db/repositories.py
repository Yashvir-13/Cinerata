"""Canonical database repositories for Films, People, Credits, and Scene Notes."""

import re
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Film, FilmCredit, NoteSearchIndex, Person, SceneNote
from app.db.models.base import utc_now
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.film import FilmInput
from app.domain.schemas.media import MediaItem
from app.domain.schemas.note import DraftNotePayload

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")
_PLACEHOLDER_SLUG_RE = re.compile(r"(?:^|-)draft-note(?:-\d+)?$")


def normalize_name(text: str) -> str:
    """Normalize a film title or person name for deduplication checks."""
    return _NON_ALNUM_RE.sub(" ", text.lower()).strip()


def slugify(text: str) -> str:
    """Build a URL-safe slug from a Scene Note title."""
    slug = _NON_ALNUM_RE.sub("-", text.lower()).strip("-")
    return slug or "scene-note"


async def _generate_unique_slug(
    session: AsyncSession,
    title: str,
    *,
    exclude_note_id: str | None = None,
) -> str:
    base = slugify(title)
    stmt = select(SceneNote.slug).where(
        (SceneNote.slug == base) | (SceneNote.slug.like(f"{base}-%"))
    )
    if exclude_note_id is not None:
        stmt = stmt.where(SceneNote.id != exclude_note_id)
    existing = (await session.execute(stmt)).scalars().all()
    if base not in existing:
        return base

    taken = set(existing)
    counter = 2
    while f"{base}-{counter}" in taken:
        counter += 1
    return f"{base}-{counter}"


async def upsert_canonical_film(session: AsyncSession, film: FilmInput) -> Film:
    """Return an existing canonical Film (by tmdb_id or normalized title+year) or create one."""
    norm_title = normalize_name(film.title)
    existing: Film | None = None

    if film.tmdb_id is not None:
        existing = (
            await session.execute(select(Film).where(Film.tmdb_id == film.tmdb_id))
        ).scalar_one_or_none()

    if existing is None:
        year_clause = Film.year.is_(None) if film.year is None else Film.year == film.year
        existing = (
            await session.execute(
                select(Film).where(
                    Film.tmdb_id.is_(None),
                    Film.normalized_title == norm_title,
                    year_clause,
                )
            )
        ).scalar_one_or_none()

    if existing is not None:
        if film.tmdb_id is not None and existing.tmdb_id is None:
            existing.tmdb_id = film.tmdb_id
        if film.poster_url:
            existing.poster_url = film.poster_url
        if film.backdrop_url:
            existing.backdrop_url = film.backdrop_url
        if film.accent_light:
            existing.accent_light = film.accent_light
        if film.accent_dark:
            existing.accent_dark = film.accent_dark
        if film.film_url:
            existing.film_url = film.film_url
        if film.source_embed_url:
            existing.source_embed_url = film.source_embed_url
        await session.flush()
        return existing

    created = Film(
        tmdb_id=film.tmdb_id,
        title=film.title,
        normalized_title=norm_title,
        year=film.year,
        poster_url=film.poster_url,
        backdrop_url=film.backdrop_url,
        accent_light=film.accent_light,
        accent_dark=film.accent_dark,
        film_url=film.film_url,
        source_embed_url=film.source_embed_url,
        budget_tier=film.budget_tier.value,
    )
    # "flush" sends the INSERT to the DB transaction now so `created.id` exists,
    # without permanently committing yet (the caller decides when to commit or roll back).
    session.add(created)
    await session.flush()
    return created


async def upsert_canonical_person(
    session: AsyncSession,
    name: str,
    tmdb_person_id: int | None,
    profile_url: str | None,
) -> Person:
    """Return an existing canonical Person (by tmdb_person_id or normalized name) or create one."""
    clean_name = name.strip()
    norm_name = normalize_name(clean_name)
    existing: Person | None = None

    if tmdb_person_id is not None:
        existing = (
            await session.execute(select(Person).where(Person.tmdb_person_id == tmdb_person_id))
        ).scalar_one_or_none()

    if existing is None and tmdb_person_id is None:
        existing = (
            await session.execute(
                select(Person).where(
                    Person.tmdb_person_id.is_(None),
                    Person.normalized_name == norm_name,
                )
            )
        ).scalar_one_or_none()

    if existing is not None:
        if profile_url:
            existing.profile_url = profile_url
        await session.flush()
        return existing

    created = Person(
        tmdb_person_id=tmdb_person_id,
        name=clean_name,
        normalized_name=norm_name,
        profile_url=profile_url,
    )
    session.add(created)
    await session.flush()
    return created


async def upsert_film_credits(
    session: AsyncSession,
    film_id: str,
    credits: Sequence[CreditInput],
) -> list[FilmCredit]:
    """Attach canonical crew and cast credits to a Film without creating duplicate rows."""
    saved: list[FilmCredit] = []
    for credit in credits:
        person = await upsert_canonical_person(
            session,
            name=credit.name,
            tmdb_person_id=credit.tmdb_person_id,
            profile_url=credit.profile_url,
        )
        character = credit.character_name.strip() if credit.character_name else None
        job_title = credit.job_title.strip() if credit.job_title else None
        # Match on job_title too so one person holding two roles in the same bucket
        # (e.g. Gaffer + Best Boy Electric) keeps both real credits.
        # Avoid adding a blank-job duplicate when a titled row for (person, role) already exists.
        existing = (
            await session.execute(
                select(FilmCredit).where(
                    FilmCredit.film_id == film_id,
                    FilmCredit.person_id == person.id,
                    FilmCredit.role == credit.role.value,
                    func.coalesce(FilmCredit.job_title, "") == (job_title or ""),
                    func.coalesce(FilmCredit.character_name, "") == (character or ""),
                )
            )
        ).scalar_one_or_none()

        if existing is None and job_title is None:
            existing = (
                await session.execute(
                    select(FilmCredit).where(
                        FilmCredit.film_id == film_id,
                        FilmCredit.person_id == person.id,
                        FilmCredit.role == credit.role.value,
                        func.coalesce(FilmCredit.character_name, "") == (character or ""),
                    )
                )
            ).scalars().first()
        elif existing is None and job_title is not None:
            # Upgrade an existing blank job_title row instead of creating a duplicate credit.
            blank_row = (
                await session.execute(
                    select(FilmCredit).where(
                        FilmCredit.film_id == film_id,
                        FilmCredit.person_id == person.id,
                        FilmCredit.role == credit.role.value,
                        func.coalesce(FilmCredit.job_title, "") == "",
                        func.coalesce(FilmCredit.character_name, "") == (character or ""),
                    )
                )
            ).scalars().first()
            if blank_row is not None:
                blank_row.job_title = job_title
                await session.flush()
                saved.append(blank_row)
                continue

        if existing is not None:
            saved.append(existing)
            continue

        row = FilmCredit(
            film_id=film_id,
            person_id=person.id,
            role=credit.role.value,
            job_title=job_title,
            character_name=character,
        )
        session.add(row)
        await session.flush()
        saved.append(row)

    return saved


async def create_scene_note(
    session: AsyncSession,
    *,
    film_id: str,
    draft: DraftNotePayload,
    raw_transcript: str,
    source_type: SourceType,
    source_url: str | None,
    source_name: str | None = None,
    media: Sequence[MediaItem],
    status: NoteStatus = NoteStatus.DRAFT,
    submitted_by_kind: ContributorKind = ContributorKind.COMMUNITY,
    submitted_by_name: str | None = None,
    contributor_verified: bool = False,
    created_by_user_id: str | None = None,
) -> SceneNote:
    """Persist a new Scene Note draft with a unique URL slug."""
    slug = await _generate_unique_slug(session, draft.title)
    clean_contributor = submitted_by_name.strip() if submitted_by_name else None
    note = SceneNote(
        slug=slug,
        film_id=film_id,
        title=draft.title,
        department=draft.department.value,
        problem=draft.problem,
        failed_attempt=draft.failed_attempt,
        fix=draft.fix,
        lesson=draft.lesson,
        source_name=source_name or draft.source_name,
        diagram_key=draft.diagram_key,
        tags=[tag.strip().lower() for tag in draft.tags if tag.strip()],
        quotes_json=[quote.model_dump() for quote in draft.quotes],
        media_json=[item.model_dump() for item in media],
        raw_transcript=raw_transcript,
        source_type=source_type.value,
        source_url=source_url,
        status=status.value,
        submitted_by_kind=submitted_by_kind.value,
        submitted_by_name=clean_contributor or None,
        # Default stays False even when submitted_by_kind is "filmmaker" so nobody
        # can self-assign a verified badge without a curator check.
        contributor_verified=contributor_verified,
        created_by_user_id=created_by_user_id,
    )
    session.add(note)
    await session.flush()
    return note


async def replace_search_chunks(
    session: AsyncSession,
    *,
    note_id: str,
    chunks: Sequence[Mapping[str, Any]],
) -> None:
    """Atomically replace a Scene Note's derived search index rows inside the current txn."""
    await session.execute(
        delete(NoteSearchIndex).where(NoteSearchIndex.scene_note_id == note_id)
    )

    # Postgres stores a tokenized `tsvector` for full-text search; SQLite stores plain text.
    bind = session.get_bind()
    is_postgres = bind is not None and bind.dialect.name == "postgresql"

    for chunk in chunks:
        content = str(chunk["content"])
        index_row = NoteSearchIndex(
            scene_note_id=note_id,
            chunk_kind=str(chunk["chunk_kind"]),
            content=content,
            start_ms=chunk.get("start_ms"),
            tsv=func.to_tsvector("english", content) if is_postgres else content,
            embedding=chunk.get("embedding"),
        )
        session.add(index_row)


async def publish_scene_note(
    session: AsyncSession,
    *,
    note_id: str,
    approved_payload: DraftNotePayload,
    chunks: Sequence[Mapping[str, Any]],
) -> SceneNote:
    """Approve a Scene Note and atomically replace its derived search index rows."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise ValueError(f"Scene Note {note_id!r} was not found.")

    note.title = approved_payload.title
    # Replace placeholder `*-draft-note` slugs on first publish, without breaking real URLs later.
    if _PLACEHOLDER_SLUG_RE.search(note.slug):
        candidate_base = slugify(approved_payload.title)
        if not _PLACEHOLDER_SLUG_RE.search(candidate_base):
            note.slug = await _generate_unique_slug(
                session, approved_payload.title, exclude_note_id=note.id
            )
    note.department = approved_payload.department.value
    note.problem = approved_payload.problem
    note.failed_attempt = approved_payload.failed_attempt
    note.fix = approved_payload.fix
    note.lesson = approved_payload.lesson
    if approved_payload.source_name is not None:
        note.source_name = approved_payload.source_name.strip() or None
    if approved_payload.diagram_key is not None:
        note.diagram_key = approved_payload.diagram_key.strip() or None
    note.tags = [tag.strip().lower() for tag in approved_payload.tags if tag.strip()]
    note.quotes_json = [quote.model_dump() for quote in approved_payload.quotes]
    note.status = NoteStatus.PUBLISHED.value
    note.published_at = utc_now()

    await replace_search_chunks(session, note_id=note.id, chunks=chunks)
    await session.flush()
    return note


async def list_published_notes(
    session: AsyncSession,
    *,
    department: Department | None = None,
    budget_tier: BudgetTier | None = None,
    limit: int = 50,
) -> list[SceneNote]:
    """List published Scene Notes ordered newest first."""
    stmt = (
        select(SceneNote)
        .join(Film, SceneNote.film_id == Film.id)
        .where(SceneNote.status == NoteStatus.PUBLISHED.value)
    )
    if department is not None:
        stmt = stmt.where(SceneNote.department == department.value)
    if budget_tier is not None:
        stmt = stmt.where(Film.budget_tier == budget_tier.value)

    stmt = stmt.order_by(SceneNote.published_at.desc(), SceneNote.created_at.desc()).limit(limit)
    rows = (await session.execute(stmt)).scalars().all()
    return list(rows)


async def get_note_by_slug(session: AsyncSession, slug: str) -> SceneNote | None:
    """Fetch a single Scene Note by its unique slug."""
    return (
        await session.execute(select(SceneNote).where(SceneNote.slug == slug))
    ).scalar_one_or_none()
