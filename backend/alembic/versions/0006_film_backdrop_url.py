"""Add nullable backdrop_url on films and clear hardcoded note diagram keys.

Revision ID: 0006_film_backdrop_url
Revises: 0005_quote_source_optional
Create Date: 2026-12-25
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_film_backdrop_url"
down_revision: str | None = "0005_quote_source_optional"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("films", sa.Column("backdrop_url", sa.Text(), nullable=True))
    # Clear hardcoded per-article SVG diagram keys; diagrams now live strictly on /guide.
    op.execute("UPDATE scene_notes SET diagram_key = NULL WHERE diagram_key IS NOT NULL")


def downgrade() -> None:
    op.drop_column("films", "backdrop_url")
