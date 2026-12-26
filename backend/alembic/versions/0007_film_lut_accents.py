"""Add optional hand-curated film LUT accent colors on films.

Revision ID: 0007_film_lut_accents
Revises: 0006_film_backdrop_url
Create Date: 2026-12-25
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_film_lut_accents"
down_revision: str | None = "0006_film_backdrop_url"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("films", sa.Column("accent_light", sa.Text(), nullable=True))
    op.add_column("films", sa.Column("accent_dark", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("films", "accent_dark")
    op.drop_column("films", "accent_light")
