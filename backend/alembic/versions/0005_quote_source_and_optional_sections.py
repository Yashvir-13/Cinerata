"""Add source_name, diagram_key, and make failed_attempt & lesson optional.

Revision ID: 0005_quote_source_optional
Revises: 0004_rls_and_note_owner
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_quote_source_optional"
down_revision: str | None = "0004_rls_and_note_owner"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("scene_notes", sa.Column("source_name", sa.Text(), nullable=True))
    op.add_column("scene_notes", sa.Column("diagram_key", sa.Text(), nullable=True))
    # Making What Failed and Lesson optional stops forcing filler text when a source
    # doesn't explicitly mention a failed attempt or a general takeaway.
    op.alter_column("scene_notes", "failed_attempt", existing_type=sa.Text(), nullable=True)
    op.alter_column("scene_notes", "lesson", existing_type=sa.Text(), nullable=True)


def downgrade() -> None:
    op.execute("UPDATE scene_notes SET failed_attempt = '' WHERE failed_attempt IS NULL")
    op.execute("UPDATE scene_notes SET lesson = '' WHERE lesson IS NULL")
    op.alter_column("scene_notes", "lesson", existing_type=sa.Text(), nullable=False)
    op.alter_column("scene_notes", "failed_attempt", existing_type=sa.Text(), nullable=False)
    op.drop_column("scene_notes", "diagram_key")
    op.drop_column("scene_notes", "source_name")
