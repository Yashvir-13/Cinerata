"""Community trust, personal bookmarks, study ledger, and cookieless daily analytics models."""

from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import Uuid

from app.db.models.base import Base, new_uuid, utc_now


class NoteCorrection(Base):
    """Reader-submitted correction tied to a published Scene Note."""

    __tablename__ = "note_corrections"
    __table_args__ = (
        CheckConstraint(
            "issue_type IN ('quote', 'timestamp', 'credit', 'factual', 'link')",
            name="issue_type_valid",
        ),
        CheckConstraint(
            "status IN ('open', 'accepted', 'dismissed')",
            name="status_valid",
        ),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    scene_note_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("scene_notes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    issue_type: Mapped[str] = mapped_column(Text, nullable=False)
    quote_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    timestamp_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    details: Mapped[str] = mapped_column(Text, nullable=False)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_by_user_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="open", server_default="open", index=True
    )
    curator_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )


class SavedNote(Base):
    """Private bookmark linking a signed-in user to a Scene Note."""

    __tablename__ = "saved_notes"

    user_id: Mapped[str] = mapped_column(Text, primary_key=True)
    scene_note_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("scene_notes.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )


class StudiedNote(Base):
    """Private personal study record (zero streaks, XP, or public leaderboards)."""

    __tablename__ = "studied_notes"

    user_id: Mapped[str] = mapped_column(Text, primary_key=True)
    scene_note_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("scene_notes.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    studied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )


class NoteDailyStat(Base):
    """Cookieless daily rollup counters per Scene Note (zero PII or IP storage)."""

    __tablename__ = "note_daily_stats"

    scene_note_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("scene_notes.id", ondelete="CASCADE"),
        primary_key=True,
    )
    stat_date: Mapped[date] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    saves: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    source_clicks: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    reads_completed: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
