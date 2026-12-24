"""Enable RLS on all remaining public tables and track draft ownership.

Revision ID: 0004_rls_and_note_owner
Revises: 0003_profiles_auth
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_rls_and_note_owner"
down_revision: str | None = "0003_profiles_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLES_TO_LOCK = (
    "films",
    "people",
    "film_credits",
    "scene_notes",
    "note_search_index",
    "alembic_version",
)


def upgrade() -> None:
    op.add_column(
        "scene_notes",
        sa.Column("created_by_user_id", sa.Text(), nullable=True),
    )
    op.create_index("ix_scene_notes_created_by_user_id", "scene_notes", ["created_by_user_id"])

    # Enable RLS with zero public policies (default-deny for Supabase anon/authenticated Data API).
    # FastAPI connects as the DB owner so all server-side reads/writes keep working unchanged.
    for table in _TABLES_TO_LOCK:
        op.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    for table in reversed(_TABLES_TO_LOCK):
        op.execute(f'ALTER TABLE public."{table}" DISABLE ROW LEVEL SECURITY')
    op.drop_index("ix_scene_notes_created_by_user_id", table_name="scene_notes")
    op.drop_column("scene_notes", "created_by_user_id")
