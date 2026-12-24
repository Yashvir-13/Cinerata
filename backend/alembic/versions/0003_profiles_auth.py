"""Create profiles table with RLS for server-controlled roles.

Revision ID: 0003_profiles_auth
Revises: 0002_scene_note_provenance
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_profiles_auth"
down_revision: str | None = "0002_scene_note_provenance"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "profiles",
        sa.Column("user_id", sa.Text(), primary_key=True),
        sa.Column("role", sa.Text(), nullable=False, server_default="reader"),
        sa.Column("display_name", sa.Text(), nullable=True),
        sa.Column(
            "verified_person_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("people.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "role IN ('reader', 'curator', 'admin')",
            name="profile_role_valid",
        ),
    )
    op.create_index("ix_profiles_verified_person_id", "profiles", ["verified_person_id"])
    # Enable RLS on every exposed table in `public`; users may only read their own profile.
    op.execute("ALTER TABLE profiles ENABLE ROW LEVEL SECURITY")
    op.execute(
        'CREATE POLICY "users_read_own_profile" ON profiles '
        "FOR SELECT TO authenticated "
        "USING ((select auth.uid())::text = user_id)"
    )


def downgrade() -> None:
    op.execute('DROP POLICY IF EXISTS "users_read_own_profile" ON profiles')
    op.drop_table("profiles")
