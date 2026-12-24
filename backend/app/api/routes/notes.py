"""Scene Note submission, review, approval, browse, film, and person routes."""

import logging
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from langgraph.types import Command
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import AuthUser, get_current_user, require_curator
from app.api.deps import AppServices, get_services
from app.api.rate_limit import make_rate_limit_dependency
from app.db.models import Film, FilmCredit, Person, Profile, SceneNote
from app.db.repositories import (
    create_scene_note,
    get_note_by_slug,
    publish_scene_note,
    upsert_canonical_film,
    upsert_film_credits,
)
from app.db.session import get_db_session
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.credit_role import CreditRole
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.enums.user_role import UserRole
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.media import MediaItem
from app.domain.schemas.note import DraftNotePayload, NoteDetailOut, SubmissionRequest
from app.domain.schemas.quote import QuoteItem
from app.services.quote_verifier import verify_quotes
from app.services.search import build_index_chunks
from app.services.storage import resolve_note_cover

router = APIRouter(prefix="/api", tags=["notes"])
logger = logging.getLogger(__name__)
_CURATOR_ROLES = frozenset({UserRole.CURATOR.value, UserRole.ADMIN.value})
_submit_rate_limit = make_rate_limit_dependency(name="submit", max_requests=10, window_seconds=60.0)


async def _load_film_credits(session: AsyncSession, film_id: str) -> list[CreditInput]:
    rows = (
        await session.execute(
            select(FilmCredit, Person)
            .join(Person, FilmCredit.person_id == Person.id)
            .where(FilmCredit.film_id == film_id)
        )
    ).all()
    return [
        CreditInput(
            name=person.name,
            tmdb_person_id=person.tmdb_person_id,
            role=CreditRole(credit.role),
            job_title=credit.job_title,
            character_name=credit.character_name,
            profile_url=person.profile_url,
        )
        for credit, person in rows
    ]


async def _to_note_detail(session: AsyncSession, note: SceneNote) -> NoteDetailOut:
    film = await session.get(Film, note.film_id)
    if film is None:
        raise HTTPException(status_code=404, detail="Film for this Scene Note was not found.")
    credits = await _load_film_credits(session, film.id)
    return NoteDetailOut(
        id=note.id,
        slug=note.slug,
        title=note.title,
        department=Department(note.department),
        problem=note.problem,
        failed_attempt=note.failed_attempt,
        fix=note.fix,
        lesson=note.lesson,
        tags=list(note.tags),
        quotes=[QuoteItem.model_validate(q) for q in note.quotes_json],
        media=[MediaItem.model_validate(m) for m in note.media_json],
        source_type=SourceType(note.source_type),
        source_url=note.source_url,
        status=NoteStatus(note.status),
        submitted_by_kind=ContributorKind(note.submitted_by_kind),
        submitted_by_name=note.submitted_by_name,
        contributor_verified=note.contributor_verified,
        film_title=film.title,
        film_year=film.year,
        budget_tier=BudgetTier(film.budget_tier),
        source_embed_url=film.source_embed_url,
        poster_url=film.poster_url,
        credits=credits,
        published_at=note.published_at,
        created_at=note.created_at,
    )


@router.get("/me")
async def get_me(
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return the signed-in user's server-controlled role and verified filmmaker link."""
    profile = await session.get(Profile, user.user_id)
    return {
        "user_id": user.user_id,
        "email": user.email,
        "role": profile.role if profile is not None else UserRole.READER.value,
        "verified_person_id": profile.verified_person_id if profile is not None else None,
    }


@router.get("/departments")
async def list_department_counts(
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, int]:
    """Return counts of published Scene Notes per department for the Browse filter bar."""
    stmt = (
        select(SceneNote.department, func.count(SceneNote.id))
        .where(SceneNote.status == NoteStatus.PUBLISHED.value)
        .group_by(SceneNote.department)
    )
    rows = (await session.execute(stmt)).all()
    return {str(dept): int(count) for dept, count in rows}


@router.post("/submissions", status_code=status.HTTP_201_CREATED)
async def create_submission(
    body: SubmissionRequest,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    _rl: None = Depends(_submit_rate_limit),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Save canonical film/credits, run the 4-step intake workflow, and pause for review."""
    film = await upsert_canonical_film(session, body.film)
    if body.credits:
        await upsert_film_credits(session, film.id, body.credits)

    initial_state: dict[str, Any] = {
        "source_type": body.source_type,
        "source_url": body.source_url,
        "source_text": body.source_text,
        "audio_storage_key": body.audio_storage_key,
    }
    placeholder_draft = DraftNotePayload(
        title=f"{film.title} — Draft Note",
        department=Department.DIRECTING,
        problem="Waiting for intake draft.",
        failed_attempt="Waiting for intake draft.",
        fix="Waiting for intake draft.",
        lesson="Waiting for intake draft.",
    )
    # Never allow a public submission to self-verify a filmmaker badge.
    note = await create_scene_note(
        session,
        film_id=film.id,
        draft=placeholder_draft,
        raw_transcript=body.source_text or "",
        source_type=body.source_type,
        source_url=body.source_url,
        media=body.media,
        status=NoteStatus.DRAFT,
        submitted_by_kind=body.submitted_by_kind,
        submitted_by_name=body.submitted_by_name,
        contributor_verified=False,
        created_by_user_id=user.user_id,
    )

    config: Any = {"configurable": {"thread_id": note.id}}
    result = await services.intake_graph.ainvoke(initial_state, config=config)

    draft: DraftNotePayload | None = result.get("draft")
    note.raw_transcript = str(result.get("raw_transcript") or note.raw_transcript)
    if draft is not None:
        note.title = draft.title
        note.department = draft.department.value
        note.problem = draft.problem
        note.failed_attempt = draft.failed_attempt
        note.fix = draft.fix
        note.lesson = draft.lesson
        note.tags = [t.strip().lower() for t in draft.tags if t.strip()]
        note.quotes_json = [q.model_dump() for q in draft.quotes]

    final_status: NoteStatus = result.get("status", NoteStatus.DRAFT)
    note.status = final_status.value
    await session.commit()

    return {
        "id": note.id,
        "slug": note.slug,
        "film_id": film.id,
        "status": note.status,
        "submitted_by_kind": note.submitted_by_kind,
        "contributor_verified": note.contributor_verified,
        "error_message": result.get("error_message"),
        "mismatched_quotes": result.get("mismatched_quotes", []),
    }


@router.get("/notes")
async def list_notes(
    department: Department | None = Query(default=None),  # noqa: B008
    budget_tier: BudgetTier | None = Query(default=None),  # noqa: B008
    tag: str | None = Query(default=None, max_length=60),
    sort: Literal["newest", "oldest", "title"] = Query(default="newest"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> list[dict[str, Any]]:
    """List published Scene Notes with optional department, budget, tag, sort, and paging."""
    clean_tag = tag.strip().lower() if tag and tag.strip() else None
    bind = session.get_bind()
    is_postgres = bind is not None and bind.dialect.name == "postgresql"

    stmt = (
        select(SceneNote, Film)
        .join(Film, SceneNote.film_id == Film.id)
        .where(SceneNote.status == NoteStatus.PUBLISHED.value)
    )
    if department is not None:
        stmt = stmt.where(SceneNote.department == department.value)
    if budget_tier is not None:
        stmt = stmt.where(Film.budget_tier == budget_tier.value)
    if clean_tag is not None and is_postgres:
        # Uses Postgres array containment (`@>`) so the GIN index on `tags` accelerates lookups.
        stmt = stmt.where(SceneNote.tags.contains([clean_tag]))

    if sort == "oldest":
        stmt = stmt.order_by(SceneNote.published_at.asc(), SceneNote.created_at.asc())
    elif sort == "title":
        stmt = stmt.order_by(SceneNote.title.asc(), SceneNote.created_at.desc())
    else:
        stmt = stmt.order_by(SceneNote.published_at.desc(), SceneNote.created_at.desc())

    # On Postgres push LIMIT/OFFSET straight into SQL; on SQLite filter JSON tags in Python first.
    if is_postgres or clean_tag is None:
        stmt = stmt.offset(offset).limit(limit)
        rows = (await session.execute(stmt)).all()
    else:
        all_rows = (await session.execute(stmt)).all()
        filtered = [pair for pair in all_rows if clean_tag in [t.lower() for t in pair[0].tags]]
        rows = filtered[offset : offset + limit]

    payload: list[dict[str, Any]] = []
    for note, film in rows:
        cover_url, cover_is_poster = resolve_note_cover(
            note.media_json, film.poster_url, services.storage
        )
        payload.append(
            {
                "id": note.id,
                "slug": note.slug,
                "title": note.title,
                "department": note.department,
                "problem": note.problem,
                "tags": list(note.tags),
                "film_title": film.title,
                "film_year": film.year,
                "budget_tier": film.budget_tier,
                "cover_url": cover_url,
                "poster_url": film.poster_url,
                "cover_is_poster": cover_is_poster,
                "quote_count": len(note.quotes_json),
                "media_count": len(note.media_json),
                "submitted_by_kind": note.submitted_by_kind,
                "contributor_verified": note.contributor_verified,
                "published_at": note.published_at,
            }
        )
    return payload


@router.get("/notes/id/{note_id}/draft")
async def get_note_draft(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return a draft or in-review Scene Note only to its owner or a curator/admin."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    if note.created_by_user_id != user.user_id:
        profile = await session.get(Profile, user.user_id)
        if profile is None or profile.role not in _CURATOR_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to view this draft.",
            )
    quotes = [QuoteItem.model_validate(q) for q in note.quotes_json]
    mismatched = [q.quote for q in quotes if not q.verified]
    return {
        "id": note.id,
        "slug": note.slug,
        "title": note.title,
        "department": note.department,
        "problem": note.problem,
        "failed_attempt": note.failed_attempt,
        "fix": note.fix,
        "lesson": note.lesson,
        "tags": list(note.tags),
        "quotes": [q.model_dump() for q in quotes],
        "mismatched_quotes": mismatched,
        "raw_transcript": note.raw_transcript,
        "status": note.status,
        "submitted_by_kind": note.submitted_by_kind,
        "submitted_by_name": note.submitted_by_name,
        "contributor_verified": note.contributor_verified,
    }


@router.post("/notes/id/{note_id}/verify-contributor")
async def verify_note_contributor(
    note_id: str,
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Mark a Scene Note contributor verified after a curator checks real proof."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")
    note.contributor_verified = True
    await session.commit()
    return {
        "id": note.id,
        "submitted_by_kind": note.submitted_by_kind,
        "contributor_verified": note.contributor_verified,
    }


@router.post("/notes/id/{note_id}/approve", response_model=NoteDetailOut)
async def approve_note(
    note_id: str,
    body: DraftNotePayload,
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> NoteDetailOut:
    """Re-verify quotes server-side, index search chunks, resume graph, and publish."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    checked_quotes, _ = verify_quotes(body.quotes, note.raw_transcript)
    approved_payload = body.model_copy(update={"quotes": checked_quotes})

    # Populate temporary in-memory quote state so build_index_chunks sees approved text.
    note.problem = approved_payload.problem
    note.failed_attempt = approved_payload.failed_attempt
    note.fix = approved_payload.fix
    note.lesson = approved_payload.lesson
    note.quotes_json = [q.model_dump() for q in approved_payload.quotes]
    chunks = build_index_chunks(note)

    for chunk in chunks:
        try:
            chunk["embedding"] = await services.embedder.embed(str(chunk["content"]))
        except Exception:
            logger.warning("Chunk embedding failed during approve; storing NULL.", exc_info=True)
            chunk["embedding"] = None

    # Resume paused LangGraph checkpoint if present (best-effort so manual edits always work).
    config: Any = {"configurable": {"thread_id": note.id}}
    try:
        snapshot = await services.intake_graph.aget_state(config)
        if snapshot.next:
            await services.intake_graph.ainvoke(
                Command(resume=approved_payload.model_dump()), config=config
            )
    except Exception:
        logger.warning("Could not resume LangGraph checkpoint on approve.", exc_info=True)

    published = await publish_scene_note(
        session, note_id=note.id, approved_payload=approved_payload, chunks=chunks
    )
    await session.commit()
    return await _to_note_detail(session, published)


@router.get("/notes/{slug}", response_model=NoteDetailOut)
async def get_note(
    slug: str,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> NoteDetailOut:
    """Return one published Scene Note by its unique slug."""
    note = await get_note_by_slug(session, slug)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        raise HTTPException(status_code=404, detail="Scene Note not found.")
    return await _to_note_detail(session, note)


@router.get("/films/{film_id}")
async def get_film(
    film_id: str,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return canonical Film details, crew/cast credits, and its published Scene Notes."""
    film = await session.get(Film, film_id)
    if film is None:
        raise HTTPException(status_code=404, detail="Film not found.")

    credit_rows = (
        await session.execute(
            select(FilmCredit, Person)
            .join(Person, FilmCredit.person_id == Person.id)
            .where(FilmCredit.film_id == film.id)
        )
    ).all()
    notes = (
        await session.execute(
            select(SceneNote).where(
                SceneNote.film_id == film.id,
                SceneNote.status == NoteStatus.PUBLISHED.value,
            )
        )
    ).scalars().all()

    return {
        "id": film.id,
        "tmdb_id": film.tmdb_id,
        "title": film.title,
        "year": film.year,
        "poster_url": film.poster_url,
        "budget_tier": film.budget_tier,
        "credits": [
            {
                "person_id": person.id,
                "name": person.name,
                "role": credit.role,
                "job_title": credit.job_title,
                "character_name": credit.character_name,
            }
            for credit, person in credit_rows
        ],
        "notes": [
            {"id": n.id, "slug": n.slug, "title": n.title, "department": n.department}
            for n in notes
        ],
    }


@router.get("/people/{person_id}")
async def get_person(
    person_id: str,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return canonical Person details, credited Films, and published Scene Notes."""
    person = await session.get(Person, person_id)
    if person is None:
        raise HTTPException(status_code=404, detail="Person not found.")

    credit_rows = (
        await session.execute(
            select(FilmCredit, Film)
            .join(Film, FilmCredit.film_id == Film.id)
            .where(FilmCredit.person_id == person.id)
        )
    ).all()
    film_ids = list({film.id for _, film in credit_rows})
    notes = (
        (
            await session.execute(
                select(SceneNote).where(
                    SceneNote.film_id.in_(film_ids),
                    SceneNote.status == NoteStatus.PUBLISHED.value,
                )
            )
        ).scalars().all()
        if film_ids
        else []
    )

    return {
        "id": person.id,
        "tmdb_person_id": person.tmdb_person_id,
        "name": person.name,
        "profile_url": person.profile_url,
        "credits": [
            {
                "film_id": film.id,
                "film_title": film.title,
                "film_year": film.year,
                "role": credit.role,
                "job_title": credit.job_title,
            }
            for credit, film in credit_rows
        ],
        "notes": [
            {"id": n.id, "slug": n.slug, "title": n.title, "department": n.department}
            for n in notes
        ],
    }
