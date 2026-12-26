"""SceneNote ORM model holding the 4-part breakdown, quotes, and media."""

from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.db.models.base import Base, JSONBType, StringArrayType, new_uuid, utc_now
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType

# Plain text + CHECK constraints keep status/department changes simple in future migrations.
_DEPT_VALUES = ", ".join(f"'{item.value}'" for item in Department)
_SOURCE_VALUES = ", ".join(f"'{item.value}'" for item in SourceType)
_STATUS_VALUES = ", ".join(f"'{item.value}'" for item in NoteStatus)
_CONTRIBUTOR_VALUES = ", ".join(f"'{item.value}'" for item in ContributorKind)


class SceneNote(Base):
    """A real filmmaking breakdown structured as Problem -> What Failed -> Fix -> Lesson."""

    __tablename__ = "scene_notes"
    __table_args__ = (
        CheckConstraint(f"department IN ({_DEPT_VALUES})", name="department_valid"),
        CheckConstraint(f"source_type IN ({_SOURCE_VALUES})", name="source_type_valid"),
        CheckConstraint(f"status IN ({_STATUS_VALUES})", name="status_valid"),
        CheckConstraint(
            f"submitted_by_kind IN ({_CONTRIBUTOR_VALUES})",
            name="submitted_by_kind_valid",
        ),
        CheckConstraint(
            "intake_status IN ('queued', 'running', 'ready', 'failed')",
            name="intake_status_valid",
        ),
        CheckConstraint(
            "intake_stage IN ('queued', 'ingesting', 'drafting', 'verifying', 'done', 'failed')",
            name="intake_stage_valid",
        ),
        CheckConstraint(
            "draft_mode IS NULL OR draft_mode IN ('transcript', 'video_url')",
            name="draft_mode_valid",
        ),
        Index("ix_scene_notes_department_status", "department", "status"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    film_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("films.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    department: Mapped[str] = mapped_column(Text, nullable=False)
    problem: Mapped[str] = mapped_column(Text, nullable=False)
    failed_attempt: Mapped[str | None] = mapped_column(Text, nullable=True)
    fix: Mapped[str] = mapped_column(Text, nullable=False)
    lesson: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    diagram_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Tags, quotes, and media stay inside the note row so reads/approvals happen atomically.
    tags: Mapped[list[str]] = mapped_column(StringArrayType, nullable=False, default=list)
    quotes_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType, nullable=False, default=list
    )
    media_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType, nullable=False, default=list
    )
    raw_transcript: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_type: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Every new note starts as draft until quote checks run and a human clicks Approve & Publish.
    status: Mapped[str] = mapped_column(Text, nullable=False, default=NoteStatus.DRAFT.value)
    # Tracks who added the note (distinct from who made the film in film_credits).
    submitted_by_kind: Mapped[str] = mapped_column(
        Text, nullable=False, default=ContributorKind.COMMUNITY.value
    )
    submitted_by_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Never self-verified: stays False until a curator checks proof of filmmaker identity.
    contributor_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Tracks which Supabase Auth user submitted the draft (owner OR curator may read drafts).
    created_by_user_id: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
    # Durable async intake queue state (separate from editorial `status`).
    intake_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="ready", server_default="ready"
    )
    intake_stage: Mapped[str] = mapped_column(
        Text, nullable=False, default="done", server_default="done"
    )
    intake_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    draft_mode: Mapped[str | None] = mapped_column(Text, nullable=True)
    caption_fallback_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    intake_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    intake_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    intake_finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    intake_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    film: Mapped["Film"] = relationship(back_populates="scene_notes")  # type: ignore[name-defined]  # noqa: F821
    search_chunks: Mapped[list["NoteSearchIndex"]] = relationship(  # type: ignore[name-defined]  # noqa: F821
        back_populates="scene_note",
        cascade="all, delete-orphan",
    )
