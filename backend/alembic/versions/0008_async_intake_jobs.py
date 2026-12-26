"""Add durable async intake job columns and draft provenance on scene_notes.

Revision ID: 0008_async_intake_jobs
Revises: 0007_film_lut_accents
Create Date: 2026-12-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_async_intake_jobs"
down_revision: str | None = "0007_film_lut_accents"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "scene_notes",
        sa.Column(
            "intake_status",
            sa.Text(),
            nullable=False,
            server_default="ready",
        ),
    )
    op.add_column(
        "scene_notes",
        sa.Column(
            "intake_stage",
            sa.Text(),
            nullable=False,
            server_default="done",
        ),
    )
    op.add_column("scene_notes", sa.Column("intake_error", sa.Text(), nullable=True))
    op.add_column("scene_notes", sa.Column("draft_mode", sa.Text(), nullable=True))
    op.add_column("scene_notes", sa.Column("caption_fallback_reason", sa.Text(), nullable=True))
    op.add_column(
        "scene_notes",
        sa.Column("intake_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "scene_notes",
        sa.Column("intake_started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "scene_notes",
        sa.Column("intake_finished_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "scene_notes",
        sa.Column("intake_updated_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_check_constraint(
        "ck_scene_notes_intake_status_valid",
        "scene_notes",
        "intake_status IN ('queued', 'running', 'ready', 'failed')",
    )
    op.create_check_constraint(
        "ck_scene_notes_intake_stage_valid",
        "scene_notes",
        "intake_stage IN ('queued', 'ingesting', 'drafting', 'verifying', 'done', 'failed')",
    )
    op.create_check_constraint(
        "ck_scene_notes_draft_mode_valid",
        "scene_notes",
        "draft_mode IS NULL OR draft_mode IN ('transcript', 'video_url')",
    )
    # Partial index keeps crash-recovery sweeps fast even as published notes grow.
    op.create_index(
        "ix_scene_notes_intake_active",
        "scene_notes",
        ["intake_status", "intake_updated_at"],
        postgresql_where=sa.text("intake_status IN ('queued', 'running')"),
    )


def downgrade() -> None:
    op.drop_index("ix_scene_notes_intake_active", table_name="scene_notes")
    op.drop_constraint("ck_scene_notes_draft_mode_valid", "scene_notes", type_="check")
    op.drop_constraint("ck_scene_notes_intake_stage_valid", "scene_notes", type_="check")
    op.drop_constraint("ck_scene_notes_intake_status_valid", "scene_notes", type_="check")
    op.drop_column("scene_notes", "intake_updated_at")
    op.drop_column("scene_notes", "intake_finished_at")
    op.drop_column("scene_notes", "intake_started_at")
    op.drop_column("scene_notes", "intake_attempts")
    op.drop_column("scene_notes", "caption_fallback_reason")
    op.drop_column("scene_notes", "draft_mode")
    op.drop_column("scene_notes", "intake_error")
    op.drop_column("scene_notes", "intake_stage")
    op.drop_column("scene_notes", "intake_status")
