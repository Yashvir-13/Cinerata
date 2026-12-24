"""Add contributor provenance fields to scene_notes.

Revision ID: 0002_scene_note_provenance
Revises: 0001_initial_schema
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_scene_note_provenance"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "scene_notes",
        sa.Column(
            "submitted_by_kind",
            sa.Text(),
            nullable=False,
            server_default="community",
        ),
    )
    op.add_column(
        "scene_notes",
        sa.Column("submitted_by_name", sa.Text(), nullable=True),
    )
    op.add_column(
        "scene_notes",
        sa.Column(
            "contributor_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.create_check_constraint(
        "submitted_by_kind_valid",
        "scene_notes",
        "submitted_by_kind IN ('filmmaker', 'community', 'editorial')",
    )


def downgrade() -> None:
    op.drop_constraint("submitted_by_kind_valid", "scene_notes", type_="check")
    op.drop_column("scene_notes", "contributor_verified")
    op.drop_column("scene_notes", "submitted_by_name")
    op.drop_column("scene_notes", "submitted_by_kind")
