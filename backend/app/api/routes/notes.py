"""Scene Note submission, review, approval, browse, film, and person routes."""

import logging
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from langgraph.types import Command
from sqlalchemy import Boolean, Text, delete, func, literal, select
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import AuthUser, get_current_user, require_curator
from app.api.deps import AppServices, get_services
from app.api.rate_limit import make_rate_limit_dependency
from app.db.models import Film, FilmCredit, NoteSearchIndex, Person, Profile, SceneNote
from app.db.models.base import utc_now
from app.db.repositories import (
    create_scene_note,
    get_note_by_slug,
    publish_scene_note,
    replace_search_chunks,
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
from app.domain.schemas.note import (
    DraftNotePayload,
    NoteDetailOut,
    NoteNavSummary,
    SubmissionRequest,
    UpdateNoteRequest,
)
from app.domain.schemas.quote import QuoteItem
from app.services.gemini_drafter import DraftingError
from app.services.quote_verifier import verify_quotes
from app.services.revalidation import revalidate_frontend
from app.services.search import build_index_chunks
from app.services.storage import resolve_note_cover
from app.services.youtube_captions import extract_youtube_video_id

router = APIRouter(prefix="/api", tags=["notes"])
logger = logging.getLogger(__name__)
_CURATOR_ROLES = frozenset({UserRole.CURATOR.value, UserRole.ADMIN.value})
_NON_PERSON_NAMES = frozenset({"blender foundation"})
_submit_rate_limit = make_rate_limit_dependency(name="submit", max_requests=10, window_seconds=60.0)


_PUBLIC_CACHE = "public, max-age=0, s-maxage=60, stale-while-revalidate=120"
_ACTIVE_INTAKE_STATES = frozenset({"queued", "running"})


async def _revalidate_note_pages(
    services: AppServices,
    *,
    film_id: str | None = None,
    slugs: list[str] | None = None,
) -> None:
    tags = ["departments", "notes", "films", "people"]
    paths = ["/", "/films", "/people", "/feed.xml"]
    if film_id:
        tags.append(f"film:{film_id}")
        paths.append(f"/films/{film_id}")
    for slug in slugs or []:
        if slug:
            tags.append(f"note:{slug}")
            paths.append(f"/notes/{slug}")
    await revalidate_frontend(
        frontend_url=services.frontend_url,
        revalidate_secret=services.revalidate_secret,
        http_client=services.http_client,
        tags=tags,
        paths=paths,
    )


def _is_embeddable_video_url(*urls: str | None) -> bool:
    """Return True when any source URL points to an embeddable YouTube or Vimeo video."""
    for raw in urls:
        if not raw:
            continue
        low = raw.lower()
        if any(
            host in low
            for host in ("youtube.com/watch", "youtu.be/", "youtube.com/embed", "vimeo.com/")
        ):
            return True
    return False


def _has_before_after_media(media_json: list[dict[str, Any]]) -> bool:
    """Return True when a note carries both a before and an after still for comparison."""
    kinds = {str(item.get("kind", "")).lower() for item in media_json}
    return "before" in kinds and "after" in kinds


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
            person_id=person.id,
            role=CreditRole(credit.role),
            job_title=credit.job_title,
            character_name=credit.character_name,
            profile_url=person.profile_url,
        )
        for credit, person in rows
    ]


async def _is_curator_user(session: AsyncSession, user_id: str) -> bool:
    profile = await session.get(Profile, user_id)
    return profile is not None and profile.role in _CURATOR_ROLES


async def _embed_chunks_best_effort(
    chunks: list[dict[str, Any]],
    services: AppServices,
) -> None:
    for chunk in chunks:
        try:
            chunk["embedding"] = await services.embedder.embed(str(chunk["content"]))
        except Exception:
            logger.warning("Chunk embedding failed; storing NULL.", exc_info=True)
            chunk["embedding"] = None


async def _load_neighbor_notes(
    session: AsyncSession,
    note_id: str,
) -> tuple[NoteNavSummary | None, NoteNavSummary | None]:
    """Return previous and next published notes in newest-first reading order."""
    ordered = (
        await session.execute(
            select(SceneNote.id, SceneNote.slug, SceneNote.title, Film.title)
            .join(Film, SceneNote.film_id == Film.id)
            .where(SceneNote.status == NoteStatus.PUBLISHED.value)
            .order_by(SceneNote.published_at.desc(), SceneNote.created_at.desc())
        )
    ).all()
    index = next((idx for idx, row in enumerate(ordered) if row[0] == note_id), None)
    if index is None:
        return None, None
    prev_summary = (
        NoteNavSummary(
            slug=ordered[index - 1][1],
            title=ordered[index - 1][2],
            film_title=ordered[index - 1][3],
        )
        if index > 0
        else None
    )
    next_summary = (
        NoteNavSummary(
            slug=ordered[index + 1][1],
            title=ordered[index + 1][2],
            film_title=ordered[index + 1][3],
        )
        if index + 1 < len(ordered)
        else None
    )
    return prev_summary, next_summary


async def _to_note_detail(
    session: AsyncSession,
    note: SceneNote,
    *,
    include_neighbors: bool = False,
) -> NoteDetailOut:
    film = await session.get(Film, note.film_id)
    if film is None:
        raise HTTPException(status_code=404, detail="Film for this Scene Note was not found.")
    credits = await _load_film_credits(session, film.id)
    prev_note: NoteNavSummary | None = None
    next_note: NoteNavSummary | None = None
    if include_neighbors and note.status == NoteStatus.PUBLISHED.value:
        prev_note, next_note = await _load_neighbor_notes(session, note.id)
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
        source_name=note.source_name,
        diagram_key=note.diagram_key,
        draft_mode=note.draft_mode,
        caption_fallback_reason=note.caption_fallback_reason,
        status=NoteStatus(note.status),
        submitted_by_kind=ContributorKind(note.submitted_by_kind),
        submitted_by_name=note.submitted_by_name,
        contributor_verified=note.contributor_verified,
        film_id=film.id,
        film_title=film.title,
        film_year=film.year,
        budget_tier=BudgetTier(film.budget_tier),
        source_embed_url=film.source_embed_url,
        poster_url=film.poster_url,
        backdrop_url=film.backdrop_url,
        accent_light=film.accent_light,
        accent_dark=film.accent_dark,
        has_video=_is_embeddable_video_url(film.source_embed_url, note.source_url),
        has_comparison=_has_before_after_media(note.media_json),
        credits=credits,
        published_at=note.published_at,
        created_at=note.created_at,
        updated_at=note.published_at or note.created_at,
        prev_note=prev_note,
        next_note=next_note,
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
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, int]:
    """Return counts of published Scene Notes per department for the Browse filter bar."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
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
    response: Response,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    _rl: None = Depends(_submit_rate_limit),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Save canonical film/credits, queue the 4-step intake workflow, and return promptly."""
    # Only curators and admins may tag a submission as official editorial content.
    if body.submitted_by_kind == ContributorKind.EDITORIAL:
        profile = await session.get(Profile, user.user_id)
        if profile is None or profile.role not in _CURATOR_ROLES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only curators can submit notes as editorial.",
            )

    film = await upsert_canonical_film(session, body.film)
    if body.credits:
        await upsert_film_credits(session, film.id, body.credits)

    placeholder_draft = DraftNotePayload(
        title=f"{film.title} — Draft Note",
        department=Department.DIRECTING,
        problem="Waiting for intake draft.",
        failed_attempt=None,
        fix="Waiting for intake draft.",
        lesson=None,
    )
    # Never allow a public submission to self-verify a filmmaker badge.
    note = await create_scene_note(
        session,
        film_id=film.id,
        draft=placeholder_draft,
        raw_transcript=body.source_text or "",
        source_type=body.source_type,
        source_url=body.source_url,
        source_name=body.source_name,
        media=body.media,
        status=NoteStatus.DRAFT,
        submitted_by_kind=body.submitted_by_kind,
        submitted_by_name=body.submitted_by_name,
        contributor_verified=False,
        created_by_user_id=user.user_id,
    )

    if services.intake_worker is not None:
        now = utc_now()
        note.intake_status = "queued"
        note.intake_stage = "queued"
        note.intake_error = None
        note.intake_updated_at = now
        # Store initial audio_storage_key in checkpoint before enqueueing so worker finds it.
        if body.source_type == SourceType.AUDIO and body.audio_storage_key:
            await services.intake_graph.aupdate_state(
                {"configurable": {"thread_id": note.id}},
                {"audio_storage_key": body.audio_storage_key},
            )
        await session.commit()
        services.intake_worker.enqueue(note.id)
        response.status_code = status.HTTP_202_ACCEPTED
        response.headers["Location"] = f"/api/notes/id/{note.id}/draft"
        response.headers["Retry-After"] = "2"
        return {
            "id": note.id,
            "slug": note.slug,
            "film_id": film.id,
            "status": note.status,
            "intake_status": note.intake_status,
            "intake_stage": note.intake_stage,
            "draft_mode": note.draft_mode,
            "submitted_by_kind": note.submitted_by_kind,
            "contributor_verified": note.contributor_verified,
            "error_message": None,
            "mismatched_quotes": [],
        }

    # Inline fallback when unit tests construct AppServices without a background worker.
    initial_state: dict[str, Any] = {
        "source_type": body.source_type,
        "source_url": body.source_url,
        "source_name": body.source_name,
        "source_text": body.source_text,
        "audio_storage_key": body.audio_storage_key,
        "trace_id": note.id,
    }
    config: Any = {"configurable": {"thread_id": note.id}}
    result = await services.intake_graph.ainvoke(initial_state, config=config)

    draft: DraftNotePayload | None = result.get("draft")
    note.raw_transcript = str(result.get("raw_transcript") or note.raw_transcript)
    if not note.source_name and result.get("source_name"):
        note.source_name = str(result["source_name"]).strip() or None
    if result.get("draft_mode"):
        note.draft_mode = str(result["draft_mode"])
    note.caption_fallback_reason = (
        str(result["caption_fallback_reason"])
        if result.get("caption_fallback_reason")
        else None
    )
    if draft is not None:
        note.title = draft.title
        note.department = draft.department.value
        note.problem = draft.problem
        note.failed_attempt = draft.failed_attempt
        note.fix = draft.fix
        note.lesson = draft.lesson
        note.tags = [t.strip().lower() for t in draft.tags if t.strip()]
        note.quotes_json = [q.model_dump() for q in draft.quotes]
        if not note.source_name and draft.source_name:
            note.source_name = draft.source_name.strip()

    final_status: NoteStatus = result.get("status", NoteStatus.DRAFT)
    note.status = final_status.value
    err_msg = result.get("error_message")
    note.intake_status = "failed" if err_msg else "ready"
    note.intake_stage = "failed" if err_msg else "done"
    note.intake_error = str(err_msg)[:500] if err_msg else None
    note.intake_finished_at = utc_now()
    note.intake_updated_at = note.intake_finished_at
    await session.commit()

    return {
        "id": note.id,
        "slug": note.slug,
        "film_id": film.id,
        "status": note.status,
        "intake_status": note.intake_status,
        "intake_stage": note.intake_stage,
        "draft_mode": note.draft_mode,
        "submitted_by_kind": note.submitted_by_kind,
        "contributor_verified": note.contributor_verified,
        "error_message": err_msg,
        "mismatched_quotes": result.get("mismatched_quotes", []),
    }


@router.get("/notes")
async def list_notes(
    response: Response,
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
    response.headers["Cache-Control"] = _PUBLIC_CACHE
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
        # StringArrayType wraps JSON on SQLite, so .contains() emits LIKE on Postgres.
        # Explicitly use `@>` with an ARRAY(Text()) RHS bind so ix_scene_notes_tags_gin fires.
        tag_array = literal([clean_tag], type_=ARRAY(Text()))
        stmt = stmt.where(SceneNote.tags.op("@>", return_type=Boolean())(tag_array))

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
            note.media_json,
            film.poster_url,
            services.storage,
            source_url=note.source_url,
            source_embed_url=film.source_embed_url,
            backdrop_url=film.backdrop_url,
        )
        lead_quote = next(
            (q for q in note.quotes_json if q.get("verified") and q.get("quote")),
            note.quotes_json[0] if note.quotes_json else None,
        )
        payload.append(
            {
                "id": note.id,
                "slug": note.slug,
                "title": note.title,
                "department": note.department,
                "problem": note.problem,
                "source_name": note.source_name,
                "diagram_key": note.diagram_key,
                "lead_quote": (
                    {
                        "quote": lead_quote.get("quote"),
                        "start_ms": lead_quote.get("start_ms", 0),
                        "speaker": lead_quote.get("speaker"),
                        "speaker_role": lead_quote.get("speaker_role"),
                        "source_name": lead_quote.get("source_name") or note.source_name,
                    }
                    if isinstance(lead_quote, dict) and lead_quote.get("quote")
                    else None
                ),
                "tags": list(note.tags),
                "film_title": film.title,
                "film_year": film.year,
                "budget_tier": film.budget_tier,
                "cover_url": cover_url,
                "poster_url": film.poster_url,
                "backdrop_url": film.backdrop_url,
                "accent_light": film.accent_light,
                "accent_dark": film.accent_dark,
                "has_video": _is_embeddable_video_url(film.source_embed_url, note.source_url),
                "has_comparison": _has_before_after_media(note.media_json),
                "cover_is_poster": cover_is_poster,
                "quote_count": len(note.quotes_json),
                "media_count": len(note.media_json),
                "submitted_by_kind": note.submitted_by_kind,
                "contributor_verified": note.contributor_verified,
                "published_at": note.published_at,
            }
        )
    return payload


@router.get("/notes/mine")
async def list_my_notes(
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """List Scene Notes created by the signed-in user across draft, in-review, and published."""
    rows = (
        await session.execute(
            select(SceneNote, Film)
            .join(Film, SceneNote.film_id == Film.id)
            .where(SceneNote.created_by_user_id == user.user_id)
            .order_by(SceneNote.created_at.desc())
        )
    ).all()
    return [
        {
            "id": note.id,
            "slug": note.slug,
            "title": note.title,
            "department": note.department,
            "status": note.status,
            "intake_status": note.intake_status,
            "intake_stage": note.intake_stage,
            "intake_error": note.intake_error,
            "film_id": film.id,
            "film_title": film.title,
            "film_year": film.year,
            "submitted_by_kind": note.submitted_by_kind,
            "contributor_verified": note.contributor_verified,
            "quote_count": len(note.quotes_json),
            "verified_quote_count": sum(1 for q in note.quotes_json if q.get("verified")),
            "published_at": note.published_at,
            "created_at": note.created_at,
        }
        for note, film in rows
    ]


@router.get("/queue")
async def list_review_queue(
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """Return unpublished drafts and in-review notes oldest-first for curator review."""
    rows = (
        await session.execute(
            select(SceneNote, Film)
            .join(Film, SceneNote.film_id == Film.id)
            .where(
                SceneNote.status.in_(
                    [NoteStatus.IN_REVIEW.value, NoteStatus.DRAFT.value]
                )
            )
            .order_by(SceneNote.created_at.asc())
        )
    ).all()
    return [
        {
            "id": note.id,
            "slug": note.slug,
            "title": note.title,
            "department": note.department,
            "status": note.status,
            "intake_status": note.intake_status,
            "intake_stage": note.intake_stage,
            "intake_error": note.intake_error,
            "film_id": film.id,
            "film_title": film.title,
            "film_year": film.year,
            "submitted_by_kind": note.submitted_by_kind,
            "submitted_by_name": note.submitted_by_name,
            "contributor_verified": note.contributor_verified,
            "quote_count": len(note.quotes_json),
            "verified_quote_count": sum(1 for q in note.quotes_json if q.get("verified")),
            "created_at": note.created_at,
        }
        for note, film in rows
    ]


@router.get("/notes/id/{note_id}/draft")
async def get_note_draft(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Return a Scene Note for editing only to its owner (unpublished) or a curator/admin."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    is_curator = await _is_curator_user(session, user.user_id)
    if note.created_by_user_id != user.user_id and not is_curator:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this draft.",
        )

    intake_error: str | None = note.intake_error
    draft_mode: str | None = note.draft_mode
    if (intake_error is None or draft_mode is None) and (
        note.intake_status not in _ACTIVE_INTAKE_STATES
    ):
        try:
            snapshot = await services.intake_graph.aget_state(
                {"configurable": {"thread_id": note.id}}
            )
            values = snapshot.values if isinstance(snapshot.values, dict) else {}
            if intake_error is None:
                raw_error = values.get("error_message")
                if isinstance(raw_error, str) and raw_error.strip():
                    intake_error = raw_error.strip()
            if draft_mode is None:
                raw_mode = values.get("draft_mode")
                if isinstance(raw_mode, str) and raw_mode.strip():
                    draft_mode = raw_mode.strip()
        except Exception:
            logger.warning("Could not inspect LangGraph checkpoint for draft %s.", note.id)

    film = await session.get(Film, note.film_id)
    quotes = [QuoteItem.model_validate(q) for q in note.quotes_json]
    mismatched = [q.quote for q in quotes if not q.verified]
    return {
        "id": note.id,
        "slug": note.slug,
        "film_id": note.film_id,
        "film_title": film.title if film is not None else "",
        "film_year": film.year if film is not None else None,
        "title": note.title,
        "department": note.department,
        "problem": note.problem,
        "failed_attempt": note.failed_attempt,
        "fix": note.fix,
        "lesson": note.lesson,
        "tags": list(note.tags),
        "quotes": [q.model_dump() for q in quotes],
        "media": [MediaItem.model_validate(m).model_dump() for m in note.media_json],
        "source_type": note.source_type,
        "source_url": note.source_url,
        "source_name": note.source_name,
        "diagram_key": note.diagram_key,
        "mismatched_quotes": mismatched,
        "raw_transcript": note.raw_transcript,
        "intake_status": note.intake_status,
        "intake_stage": note.intake_stage,
        "intake_error": intake_error,
        "intake_attempts": note.intake_attempts,
        "intake_started_at": note.intake_started_at,
        "intake_finished_at": note.intake_finished_at,
        "intake_updated_at": note.intake_updated_at,
        "draft_mode": draft_mode,
        "caption_fallback_reason": note.caption_fallback_reason,
        "status": note.status,
        "submitted_by_kind": note.submitted_by_kind,
        "submitted_by_name": note.submitted_by_name,
        "contributor_verified": note.contributor_verified,
        "can_publish": is_curator,
    }


@router.patch("/notes/id/{note_id}")
async def update_note(
    note_id: str,
    body: UpdateNoteRequest,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Save edits to a draft (owner or curator) or update a published note (curator only)."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    is_curator = await _is_curator_user(session, user.user_id)
    is_owner = note.created_by_user_id == user.user_id
    if not is_curator:
        if not is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to edit this note.",
            )
        if note.status == NoteStatus.PUBLISHED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only curators can edit published notes.",
            )

    checked_quotes, mismatched = verify_quotes(body.quotes, note.raw_transcript)
    note.title = body.title
    note.department = body.department.value
    note.problem = body.problem
    note.failed_attempt = body.failed_attempt
    note.fix = body.fix
    note.lesson = body.lesson
    note.tags = [tag.strip().lower() for tag in body.tags if tag.strip()]
    note.quotes_json = [q.model_dump() for q in checked_quotes]
    note.source_name = body.source_name.strip() if body.source_name else note.source_name
    note.diagram_key = body.diagram_key.strip() if body.diagram_key else note.diagram_key
    if body.media is not None:
        note.media_json = [m.model_dump() for m in body.media]

    if note.status == NoteStatus.PUBLISHED.value:
        chunks = build_index_chunks(note)
        await _embed_chunks_best_effort(chunks, services)
        await replace_search_chunks(session, note_id=note.id, chunks=chunks)

    await session.commit()
    if note.status == NoteStatus.PUBLISHED.value:
        await _revalidate_note_pages(services, film_id=note.film_id, slugs=[note.slug])
    return {
        "id": note.id,
        "slug": note.slug,
        "status": note.status,
        "quotes": [q.model_dump() for q in checked_quotes],
        "mismatched_quotes": mismatched,
    }


@router.post("/notes/id/{note_id}/retry-draft")
async def retry_note_draft(
    note_id: str,
    response: Response,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Re-run drafting from saved raw_transcript or public YouTube URL (owner or curator)."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    is_curator = await _is_curator_user(session, user.user_id)
    if note.created_by_user_id != user.user_id and not is_curator:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to retry this draft.",
        )
    if note.status == NoteStatus.PUBLISHED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published notes cannot be re-drafted automatically.",
        )
    if note.intake_status in _ACTIVE_INTAKE_STATES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This draft is already being processed. Wait a moment and refresh.",
        )

    can_retry_youtube = (
        note.source_type == SourceType.URL.value
        and bool(note.source_url)
        and extract_youtube_video_id(note.source_url or "") is not None
    )
    if not note.raw_transcript.strip() and not can_retry_youtube:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No saved transcript is available to re-draft this note.",
        )

    if services.intake_worker is not None:
        note.intake_status = "queued"
        note.intake_stage = "queued"
        note.intake_error = None
        note.intake_updated_at = utc_now()
        await session.commit()
        services.intake_worker.enqueue(note.id)
        response.status_code = status.HTTP_202_ACCEPTED
        response.headers["Location"] = f"/api/notes/id/{note.id}/draft"
        response.headers["Retry-After"] = "2"
        return {
            "id": note.id,
            "slug": note.slug,
            "status": note.status,
            "intake_status": note.intake_status,
            "intake_stage": note.intake_stage,
            "draft_mode": note.draft_mode,
            "mismatched_quotes": [],
        }

    draft_mode: str | None = "transcript" if note.raw_transcript.strip() else "video_url"
    if note.raw_transcript.strip():
        try:
            draft = await services.drafter.draft(raw_transcript=note.raw_transcript)
        except DraftingError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(exc) or "Could not draft this note right now. Please retry shortly.",
            ) from exc
        checked_quotes, mismatched = verify_quotes(draft.quotes, note.raw_transcript)
    else:
        retry_state: dict[str, Any] = {
            "source_type": SourceType.URL,
            "source_url": note.source_url,
            "source_name": note.source_name,
            "trace_id": note.id,
            "error_message": None,
            "retry_count": 0,
        }
        result = await services.intake_graph.ainvoke(
            retry_state,
            config={"configurable": {"thread_id": note.id}},
        )
        draft_obj: DraftNotePayload | None = result.get("draft")
        if draft_obj is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(result.get("error_message") or "Could not draft this note right now."),
            )
        draft = draft_obj
        note.raw_transcript = str(result.get("raw_transcript") or note.raw_transcript)
        draft_mode = result.get("draft_mode") or "video_url"
        note.caption_fallback_reason = (
            str(result["caption_fallback_reason"])
            if result.get("caption_fallback_reason")
            else None
        )
        checked_quotes = list(draft.quotes)
        mismatched = list(result.get("mismatched_quotes") or [])
        if not note.source_name and result.get("source_name"):
            note.source_name = str(result["source_name"]).strip() or None
        note.status = result.get("status", NoteStatus.IN_REVIEW).value

    note.title = draft.title
    note.department = draft.department.value
    note.problem = draft.problem
    note.failed_attempt = draft.failed_attempt
    note.fix = draft.fix
    note.lesson = draft.lesson
    note.draft_mode = draft_mode
    note.intake_status = "ready"
    note.intake_stage = "done"
    note.intake_error = None
    note.tags = [t.strip().lower() for t in draft.tags if t.strip()]
    note.quotes_json = [q.model_dump() for q in checked_quotes]
    if not note.source_name and draft.source_name:
        note.source_name = draft.source_name.strip()

    await session.commit()
    return {
        "id": note.id,
        "slug": note.slug,
        "status": note.status,
        "intake_status": note.intake_status,
        "intake_stage": note.intake_stage,
        "draft_mode": draft_mode,
        "title": note.title,
        "department": note.department,
        "quotes": [q.model_dump() for q in checked_quotes],
        "mismatched_quotes": mismatched,
    }


@router.post("/notes/id/{note_id}/submit-for-review")
async def submit_note_for_review(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Move a contributor's draft into the curator review queue."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    is_curator = await _is_curator_user(session, user.user_id)
    if note.created_by_user_id != user.user_id and not is_curator:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to submit this draft.",
        )
    if note.status == NoteStatus.PUBLISHED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This note is already published.",
        )
    if note.intake_status in _ACTIVE_INTAKE_STATES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Wait for the draft to finish processing before submitting for review.",
        )

    note.status = NoteStatus.IN_REVIEW.value
    await session.commit()
    return {"id": note.id, "status": note.status}


@router.post("/notes/id/{note_id}/unpublish")
async def unpublish_note(
    note_id: str,
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Move a published Scene Note back to review and remove it from public search."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    note.status = NoteStatus.IN_REVIEW.value
    note.published_at = None
    await session.execute(
        delete(NoteSearchIndex).where(NoteSearchIndex.scene_note_id == note.id)
    )
    await session.commit()
    await _revalidate_note_pages(services, film_id=note.film_id, slugs=[note.slug])
    return {"id": note.id, "slug": note.slug, "status": note.status}


@router.delete("/notes/id/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> Response:
    """Delete a draft (owner or curator) or a published Scene Note (curator only)."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")

    is_curator = await _is_curator_user(session, user.user_id)
    is_owner = note.created_by_user_id == user.user_id
    if not is_curator:
        if not is_owner:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to delete this note.",
            )
        if note.status == NoteStatus.PUBLISHED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only curators can delete published notes.",
            )

    was_published = note.status == NoteStatus.PUBLISHED.value
    old_slug = note.slug
    old_film_id = note.film_id
    await session.delete(note)
    await session.commit()
    if was_published:
        await _revalidate_note_pages(services, film_id=old_film_id, slugs=[old_slug])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/notes/id/{note_id}/verify-contributor")
async def verify_note_contributor(
    note_id: str,
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Mark a Scene Note contributor verified after a curator checks real proof."""
    note = await session.get(SceneNote, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="Scene Note not found.")
    note.contributor_verified = True
    await session.commit()
    if note.status == NoteStatus.PUBLISHED.value:
        await _revalidate_note_pages(services, film_id=note.film_id, slugs=[note.slug])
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
    if note.intake_status in _ACTIVE_INTAKE_STATES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Wait for the draft to finish processing before approving.",
        )

    old_slug = note.slug
    checked_quotes, _ = verify_quotes(body.quotes, note.raw_transcript)
    approved_payload = body.model_copy(update={"quotes": checked_quotes})

    # Populate temporary in-memory quote state so build_index_chunks sees approved text.
    note.problem = approved_payload.problem
    note.failed_attempt = approved_payload.failed_attempt
    note.fix = approved_payload.fix
    note.lesson = approved_payload.lesson
    note.quotes_json = [q.model_dump() for q in approved_payload.quotes]
    chunks = build_index_chunks(note)
    await _embed_chunks_best_effort(chunks, services)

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
    await _revalidate_note_pages(
        services,
        film_id=published.film_id,
        slugs=list({old_slug, published.slug}),
    )
    return await _to_note_detail(session, published)


@router.get("/notes/{slug}", response_model=NoteDetailOut)
async def get_note(
    slug: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> NoteDetailOut:
    """Return one published Scene Note by its unique slug."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
    note = await get_note_by_slug(session, slug)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        raise HTTPException(status_code=404, detail="Scene Note not found.")
    return await _to_note_detail(session, note, include_neighbors=True)


@router.get("/films")
async def list_films(
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """List films with published Scene Notes for the /films directory page."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
    rows = (
        await session.execute(
            select(Film, func.count(SceneNote.id))
            .join(SceneNote, SceneNote.film_id == Film.id)
            .where(SceneNote.status == NoteStatus.PUBLISHED.value)
            .group_by(Film.id)
            .order_by(Film.title.asc())
        )
    ).all()
    return [
        {
            "id": film.id,
            "tmdb_id": film.tmdb_id,
            "title": film.title,
            "year": film.year,
            "poster_url": film.poster_url,
            "backdrop_url": film.backdrop_url,
            "accent_light": film.accent_light,
            "accent_dark": film.accent_dark,
            "budget_tier": film.budget_tier,
            "note_count": int(note_count),
        }
        for film, note_count in rows
    ]


@router.get("/people")
async def list_people(
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """List credited crew/cast attached to films with published Scene Notes."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
    rows = (
        await session.execute(
            select(Person, FilmCredit.role, Film.id, SceneNote.id)
            .join(FilmCredit, FilmCredit.person_id == Person.id)
            .join(Film, Film.id == FilmCredit.film_id)
            .join(SceneNote, SceneNote.film_id == Film.id)
            .where(SceneNote.status == NoteStatus.PUBLISHED.value)
            .order_by(Person.name.asc())
        )
    ).all()

    grouped: dict[str, dict[str, Any]] = {}
    for person, role, film_id, note_id in rows:
        # Exclude studio/organization entities from the individual Crew directory.
        if person.normalized_name in _NON_PERSON_NAMES:
            continue
        entry = grouped.get(person.id)
        if entry is None:
            entry = {
                "id": person.id,
                "tmdb_person_id": person.tmdb_person_id,
                "name": person.name,
                "profile_url": person.profile_url,
                "roles": [],
                "film_ids": set(),
                "note_ids": set(),
            }
            grouped[person.id] = entry
        if role not in entry["roles"]:
            entry["roles"].append(role)
        entry["film_ids"].add(film_id)
        entry["note_ids"].add(note_id)

    return [
        {
            "id": entry["id"],
            "tmdb_person_id": entry["tmdb_person_id"],
            "name": entry["name"],
            "profile_url": entry["profile_url"],
            "primary_role": entry["roles"][0] if entry["roles"] else CreditRole.OTHER.value,
            "film_count": len(entry["film_ids"]),
            "note_count": len(entry["note_ids"]),
        }
        for entry in grouped.values()
    ]


@router.get("/films/{film_id}")
async def get_film(
    film_id: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Return canonical Film details, crew/cast credits, and its published Scene Notes."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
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
            select(SceneNote)
            .where(
                SceneNote.film_id == film.id,
                SceneNote.status == NoteStatus.PUBLISHED.value,
            )
            .order_by(SceneNote.published_at.desc(), SceneNote.created_at.desc())
        )
    ).scalars().all()

    fallback_cover: str | None = film.backdrop_url or film.poster_url
    if not fallback_cover and notes:
        for n in notes:
            resolved_url, _ = resolve_note_cover(
                n.media_json,
                film.poster_url,
                services.storage,
                source_url=n.source_url,
                source_embed_url=film.source_embed_url,
                backdrop_url=film.backdrop_url,
            )
            if resolved_url:
                fallback_cover = resolved_url
                break

    note_summaries: list[dict[str, Any]] = []
    for n in notes:
        n_cover_url, n_cover_is_poster = resolve_note_cover(
            n.media_json,
            film.poster_url,
            services.storage,
            source_url=n.source_url,
            source_embed_url=film.source_embed_url,
            backdrop_url=film.backdrop_url,
        )
        note_summaries.append(
            {
                "id": n.id,
                "slug": n.slug,
                "title": n.title,
                "department": n.department,
                "source_name": n.source_name,
                "cover_url": n_cover_url,
                "backdrop_url": film.backdrop_url,
                "cover_is_poster": n_cover_is_poster,
            }
        )

    return {
        "id": film.id,
        "tmdb_id": film.tmdb_id,
        "title": film.title,
        "year": film.year,
        "poster_url": film.poster_url,
        "backdrop_url": film.backdrop_url,
        "accent_light": film.accent_light,
        "accent_dark": film.accent_dark,
        "cover_url": fallback_cover,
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
        "notes": note_summaries,
    }


@router.get("/people/{person_id}")
async def get_person(
    person_id: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return canonical Person details, credited Films, and published Scene Notes."""
    response.headers["Cache-Control"] = _PUBLIC_CACHE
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
