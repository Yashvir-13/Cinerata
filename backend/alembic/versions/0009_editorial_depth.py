"""Add note_corrections, saved_notes, studied_notes, and note_daily_stats tables.

Revision ID: 0009_editorial_depth
Revises: 0008_async_intake_jobs
Create Date: 2026-12-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_editorial_depth"
down_revision: str | None = "0008_async_intake_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_NEW_TABLES = (
    "note_corrections",
    "saved_notes",
    "studied_notes",
    "note_daily_stats",
)


def upgrade() -> None:
    op.create_table(
        "note_corrections",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column(
            "scene_note_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("scene_notes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("issue_type", sa.Text(), nullable=False),
        sa.Column("quote_text", sa.Text(), nullable=True),
        sa.Column("timestamp_ms", sa.Integer(), nullable=True),
        sa.Column("details", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("submitted_by_user_id", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False, server_default="open"),
        sa.Column("curator_note", sa.Text(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "issue_type IN ('quote', 'timestamp', 'credit', 'factual', 'link')",
            name="ck_note_corrections_issue_type_valid",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'accepted', 'dismissed')",
            name="ck_note_corrections_status_valid",
        ),
    )
    op.create_index("ix_note_corrections_scene_note_id", "note_corrections", ["scene_note_id"])
    op.create_index("ix_note_corrections_status", "note_corrections", ["status"])

    op.create_table(
        "saved_notes",
        sa.Column("user_id", sa.Text(), nullable=False),
        sa.Column(
            "scene_note_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("scene_notes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("user_id", "scene_note_id"),
    )
    op.create_index("ix_saved_notes_scene_note_id", "saved_notes", ["scene_note_id"])

    op.create_table(
        "studied_notes",
        sa.Column("user_id", sa.Text(), nullable=False),
        sa.Column(
            "scene_note_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("scene_notes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "studied_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("user_id", "scene_note_id"),
    )
    op.create_index("ix_studied_notes_scene_note_id", "studied_notes", ["scene_note_id"])

    op.create_table(
        "note_daily_stats",
        sa.Column(
            "scene_note_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("scene_notes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("stat_date", sa.Date(), nullable=False),
        sa.Column("views", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("saves", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("source_clicks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reads_completed", sa.Integer(), nullable=False, server_default="0"),
        sa.PrimaryKeyConstraint("scene_note_id", "stat_date"),
    )

    # Default-deny RLS for Supabase Data API; FastAPI connects as DB owner.
    for table in _NEW_TABLES:
        op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    for table in reversed(_NEW_TABLES):
        op.execute(f'ALTER TABLE public."{table}" DISABLE ROW LEVEL SECURITY')
    op.drop_table("note_daily_stats")
    op.drop_index("ix_studied_notes_scene_note_id", table_name="studied_notes")
    op.drop_table("studied_notes")
    op.drop_index("ix_saved_notes_scene_note_id", table_name="saved_notes")
    op.drop_table("saved_notes")
    op.drop_index("ix_note_corrections_status", table_name="note_corrections")
    op.drop_index("ix_note_corrections_scene_note_id", table_name="note_corrections")
    op.drop_table("note_corrections")
