"""Corrections, bookmarks, study progress, and cookieless private note analytics routes."""

from datetime import UTC, datetime
from typing import Any, Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import AuthUser, get_current_user, get_optional_user, require_curator
from app.api.deps import AppServices, get_services
from app.api.rate_limit import make_rate_limit_dependency
from app.db.models import (
    Film,
    NoteCorrection,
    NoteDailyStat,
    Profile,
    SavedNote,
    SceneNote,
    StudiedNote,
)
from app.db.models.base import utc_now
from app.db.session import get_db_session
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.user_role import UserRole
from app.services.revalidation import revalidate_frontend

router = APIRouter(prefix="/api", tags=["community"])
_CURATOR_ROLES = frozenset({UserRole.CURATOR.value, UserRole.ADMIN.value})
_correction_rl = make_rate_limit_dependency(name="correction", max_requests=10, window_seconds=60.0)
_event_rl = make_rate_limit_dependency(name="event", max_requests=60, window_seconds=60.0)

_EVENT_FIELD_MAP: dict[str, str] = {
    "view": "views",
    "save": "saves",
    "source_click": "source_clicks",
    "read_complete": "reads_completed",
}


class CorrectionCreateRequest(BaseModel):
    issue_type: Literal["quote", "timestamp", "credit", "factual", "link"]
    quote_text: str | None = Field(default=None, max_length=600)
    timestamp_ms: int | None = Field(default=None, ge=0)
    details: str = Field(min_length=5, max_length=1500)
    source_url: str | None = Field(default=None, max_length=500)


class CorrectionResolveRequest(BaseModel):
    status: Literal["accepted", "dismissed"]
    curator_note: str | None = Field(default=None, max_length=600)


class NoteEventRequest(BaseModel):
    event: Literal["view", "source_click", "read_complete"]


def _validate_optional_http_url(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    clean = raw.strip()
    parsed = urlparse(clean)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Source URL must start with http:// or https://.",
        )
    return clean


async def _increment_daily_stat(
    session: AsyncSession,
    *,
    scene_note_id: str,
    event_key: str,
) -> None:
    field_name = _EVENT_FIELD_MAP[event_key]
    today = datetime.now(UTC).date()
    row = await session.get(NoteDailyStat, (scene_note_id, today))
    if row is None:
        row = NoteDailyStat(
            scene_note_id=scene_note_id,
            stat_date=today,
            views=1 if field_name == "views" else 0,
            saves=1 if field_name == "saves" else 0,
            source_clicks=1 if field_name == "source_clicks" else 0,
            reads_completed=1 if field_name == "reads_completed" else 0,
        )
        session.add(row)
    else:
        setattr(row, field_name, int(getattr(row, field_name) or 0) + 1)


@router.post("/notes/id/{note_id}/corrections", status_code=status.HTTP_201_CREATED)
async def submit_correction(
    note_id: str,
    body: CorrectionCreateRequest,
    _rl: None = Depends(_correction_rl),  # noqa: B008
    user: AuthUser | None = Depends(get_optional_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Record a reader-submitted correction for curator review."""
    note = await session.get(SceneNote, note_id)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        raise HTTPException(status_code=404, detail="Published Scene Note not found.")

    clean_url = _validate_optional_http_url(body.source_url)
    row = NoteCorrection(
        scene_note_id=note.id,
        issue_type=body.issue_type,
        quote_text=body.quote_text.strip() if body.quote_text and body.quote_text.strip() else None,
        timestamp_ms=body.timestamp_ms,
        details=body.details.strip(),
        source_url=clean_url,
        submitted_by_user_id=user.user_id if user is not None else None,
        status="open",
    )
    session.add(row)
    await session.commit()
    return {"id": row.id, "status": row.status}


@router.get("/notes/{slug}/corrections")
async def list_public_note_corrections(
    slug: str,
    response: Response,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """Return only accepted corrections for public transparency on /notes/[slug]."""
    response.headers["Cache-Control"] = "public, max-age=0, s-maxage=60, stale-while-revalidate=120"
    note = (
        await session.execute(
            select(SceneNote).where(
                SceneNote.slug == slug,
                SceneNote.status == NoteStatus.PUBLISHED.value,
            )
        )
    ).scalar_one_or_none()
    if note is None:
        return []

    rows = (
        await session.execute(
            select(NoteCorrection)
            .where(
                NoteCorrection.scene_note_id == note.id,
                NoteCorrection.status == "accepted",
            )
            .order_by(NoteCorrection.resolved_at.desc(), NoteCorrection.created_at.desc())
        )
    ).scalars().all()
    return [
        {
            "id": r.id,
            "issue_type": r.issue_type,
            "curator_note": r.curator_note or r.details,
            "resolved_at": r.resolved_at or r.created_at,
        }
        for r in rows
    ]


@router.get("/corrections")
async def list_curator_corrections(
    status_filter: Literal["open", "accepted", "dismissed", "all"] = Query(
        default="open", alias="status"
    ),
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> list[dict[str, Any]]:
    """Return submitted corrections for the curator Review Queue."""
    stmt = (
        select(NoteCorrection, SceneNote, Film)
        .join(SceneNote, NoteCorrection.scene_note_id == SceneNote.id)
        .join(Film, SceneNote.film_id == Film.id)
    )
    if status_filter != "all":
        stmt = stmt.where(NoteCorrection.status == status_filter)
    stmt = stmt.order_by(NoteCorrection.created_at.asc())
    rows = (await session.execute(stmt)).all()
    return [
        {
            "id": corr.id,
            "scene_note_id": note.id,
            "note_slug": note.slug,
            "note_title": note.title,
            "film_title": film.title,
            "issue_type": corr.issue_type,
            "quote_text": corr.quote_text,
            "timestamp_ms": corr.timestamp_ms,
            "details": corr.details,
            "source_url": corr.source_url,
            "status": corr.status,
            "curator_note": corr.curator_note,
            "resolved_at": corr.resolved_at,
            "created_at": corr.created_at,
        }
        for corr, note, film in rows
    ]


@router.patch("/corrections/{correction_id}")
async def resolve_correction(
    correction_id: str,
    body: CorrectionResolveRequest,
    _curator: AuthUser = Depends(require_curator),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Accept or dismiss a reader-submitted correction."""
    row = await session.get(NoteCorrection, correction_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Correction not found.")
    note = await session.get(SceneNote, row.scene_note_id)
    row.status = body.status
    row.curator_note = body.curator_note.strip() if body.curator_note else None
    row.resolved_at = utc_now()
    await session.commit()

    if body.status == "accepted" and note is not None:
        await revalidate_frontend(
            frontend_url=services.frontend_url,
            revalidate_secret=services.revalidate_secret,
            http_client=services.http_client,
            tags=["notes", f"note:{note.slug}"],
            paths=[f"/notes/{note.slug}"],
        )

    return {
        "id": row.id,
        "status": row.status,
        "curator_note": row.curator_note,
        "resolved_at": row.resolved_at,
    }


@router.get("/notes/id/{note_id}/engagement")
async def get_note_engagement(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Return whether the signed-in user saved or studied this Scene Note."""
    saved = await session.get(SavedNote, (user.user_id, note_id))
    studied = await session.get(StudiedNote, (user.user_id, note_id))
    return {"saved": saved is not None, "studied": studied is not None}


@router.put("/notes/id/{note_id}/save")
async def save_note(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Bookmark a published Scene Note privately for the signed-in user."""
    note = await session.get(SceneNote, note_id)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        raise HTTPException(status_code=404, detail="Published Scene Note not found.")

    existing = await session.get(SavedNote, (user.user_id, note_id))
    if existing is None:
        session.add(SavedNote(user_id=user.user_id, scene_note_id=note_id))
        await _increment_daily_stat(session, scene_note_id=note_id, event_key="save")
        await session.commit()
    return {"saved": True}


@router.delete("/notes/id/{note_id}/save")
async def unsave_note(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Remove a private bookmark."""
    existing = await session.get(SavedNote, (user.user_id, note_id))
    if existing is not None:
        await session.delete(existing)
        await session.commit()
    return {"saved": False}


@router.put("/notes/id/{note_id}/studied")
async def mark_note_studied(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Mark a published Scene Note as studied privately (no streaks or scores)."""
    note = await session.get(SceneNote, note_id)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        raise HTTPException(status_code=404, detail="Published Scene Note not found.")

    existing = await session.get(StudiedNote, (user.user_id, note_id))
    if existing is None:
        session.add(StudiedNote(user_id=user.user_id, scene_note_id=note_id))
        await session.commit()
    return {"studied": True}


@router.delete("/notes/id/{note_id}/studied")
async def unmark_note_studied(
    note_id: str,
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Clear the private studied marker for a Scene Note."""
    existing = await session.get(StudiedNote, (user.user_id, note_id))
    if existing is not None:
        await session.delete(existing)
        await session.commit()
    return {"studied": False}


@router.post("/notes/id/{note_id}/event", status_code=status.HTTP_202_ACCEPTED)
async def record_note_event(
    note_id: str,
    body: NoteEventRequest,
    _rl: None = Depends(_event_rl),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, bool]:
    """Increment a cookieless daily analytics bucket for a published Scene Note."""
    note = await session.get(SceneNote, note_id)
    if note is None or note.status != NoteStatus.PUBLISHED.value:
        return {"recorded": False}
    await _increment_daily_stat(session, scene_note_id=note.id, event_key=body.event)
    await session.commit()
    return {"recorded": True}


@router.get("/account/summary")
async def get_account_summary(
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> dict[str, Any]:
    """Return private saved notes, studied progress, and author/curator analytics."""
    profile = await session.get(Profile, user.user_id)
    role = profile.role if profile is not None else UserRole.READER.value
    is_curator = role in _CURATOR_ROLES

    saved_rows = (
        await session.execute(
            select(SceneNote, Film, SavedNote.created_at)
            .join(SavedNote, SavedNote.scene_note_id == SceneNote.id)
            .join(Film, SceneNote.film_id == Film.id)
            .where(
                SavedNote.user_id == user.user_id,
                SceneNote.status == NoteStatus.PUBLISHED.value,
            )
            .order_by(SavedNote.created_at.desc())
        )
    ).all()

    studied_rows = (
        await session.execute(
            select(SceneNote.id, SceneNote.department)
            .join(StudiedNote, StudiedNote.scene_note_id == SceneNote.id)
            .where(
                StudiedNote.user_id == user.user_id,
                SceneNote.status == NoteStatus.PUBLISHED.value,
            )
        )
    ).all()

    dept_totals_rows = (
        await session.execute(
            select(SceneNote.department, func.count(SceneNote.id))
            .where(SceneNote.status == NoteStatus.PUBLISHED.value)
            .group_by(SceneNote.department)
        )
    ).all()
    studied_by_dept: dict[str, int] = {}
    for _, dept in studied_rows:
        studied_by_dept[str(dept)] = studied_by_dept.get(str(dept), 0) + 1
    study_progress = [
        {
            "department": str(dept),
            "studied": studied_by_dept.get(str(dept), 0),
            "total": int(total),
        }
        for dept, total in dept_totals_rows
        if studied_by_dept.get(str(dept), 0) > 0
    ]

    # Counts for the signed-in user's submissions.
    my_status_rows = (
        await session.execute(
            select(SceneNote.status, func.count(SceneNote.id))
            .where(SceneNote.created_by_user_id == user.user_id)
            .group_by(SceneNote.status)
        )
    ).all()
    note_counts = {"draft": 0, "in_review": 0, "published": 0}
    for st, cnt in my_status_rows:
        if st in note_counts:
            note_counts[str(st)] = int(cnt)

    # Private analytics: authors see only their own notes; curators/admins see all published notes.
    stats_stmt = (
        select(
            SceneNote.id,
            SceneNote.slug,
            SceneNote.title,
            Film.title,
            func.coalesce(func.sum(NoteDailyStat.views), 0),
            func.coalesce(func.sum(NoteDailyStat.saves), 0),
            func.coalesce(func.sum(NoteDailyStat.source_clicks), 0),
            func.coalesce(func.sum(NoteDailyStat.reads_completed), 0),
        )
        .join(Film, SceneNote.film_id == Film.id)
        .outerjoin(NoteDailyStat, NoteDailyStat.scene_note_id == SceneNote.id)
        .where(SceneNote.status == NoteStatus.PUBLISHED.value)
        .group_by(SceneNote.id, Film.title)
        .order_by(SceneNote.published_at.desc())
    )
    if not is_curator:
        stats_stmt = stats_stmt.where(SceneNote.created_by_user_id == user.user_id)
    stat_rows = (await session.execute(stats_stmt)).all()

    per_note_stats: list[dict[str, Any]] = []
    total_views = 0
    total_saves = 0
    total_clicks = 0
    total_reads = 0
    for nid, slug, title, ftitle, views, saves, clicks, reads in stat_rows:
        v_int = int(views or 0)
        s_int = int(saves or 0)
        c_int = int(clicks or 0)
        r_int = int(reads or 0)
        total_views += v_int
        total_saves += s_int
        total_clicks += c_int
        total_reads += r_int
        per_note_stats.append(
            {
                "id": nid,
                "slug": slug,
                "title": title,
                "film_title": ftitle,
                "views": v_int,
                "saves": s_int,
                "source_clicks": c_int,
                "reads_completed": r_int,
            }
        )
    totals: dict[str, int] = {
        "views": total_views,
        "saves": total_saves,
        "source_clicks": total_clicks,
        "reads_completed": total_reads,
    }

    return {
        "role": role,
        "verified_person_id": profile.verified_person_id if profile is not None else None,
        "note_counts": note_counts,
        "saved_notes": [
            {
                "id": note.id,
                "slug": note.slug,
                "title": note.title,
                "department": note.department,
                "film_title": film.title,
                "film_year": film.year,
                "saved_at": saved_at,
            }
            for note, film, saved_at in saved_rows
        ],
        "studied_count": len(studied_rows),
        "study_progress": study_progress,
        "analytics_scope": "all" if is_curator else "mine",
        "analytics_totals": totals,
        "note_stats": per_note_stats,
    }
