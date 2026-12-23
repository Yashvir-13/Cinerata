"""Initial SceneNotes canonical schema with pgvector and full-text indexes.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Enable pgvector so Postgres supports the VECTOR(768) column and HNSW cosine index.
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "films",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("tmdb_id", sa.Integer(), nullable=True, unique=True),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("normalized_title", sa.Text(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("poster_url", sa.Text(), nullable=True),
        sa.Column("film_url", sa.Text(), nullable=True),
        sa.Column("source_embed_url", sa.Text(), nullable=True),
        sa.Column("budget_tier", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "budget_tier IN ('no_budget', 'low', 'indie', 'studio')",
            name="budget_tier_valid",
        ),
    )
    op.create_index("ix_films_normalized_title", "films", ["normalized_title"])
    op.create_index("ix_films_normalized_title_year", "films", ["normalized_title", "year"])
    # Partial unique index: only applies to unlisted indie films (where tmdb_id is NULL).
    # COALESCE(year, 0) ensures two undated entries with the same title still deduplicate.
    op.execute(
        "CREATE UNIQUE INDEX uq_films_unlisted_title_year "
        "ON films (normalized_title, COALESCE(year, 0)) WHERE tmdb_id IS NULL"
    )

    op.create_table(
        "people",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("tmdb_person_id", sa.Integer(), nullable=True, unique=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("normalized_name", sa.Text(), nullable=False),
        sa.Column("profile_url", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_people_normalized_name", "people", ["normalized_name"])
    # Partial unique index prevents duplicate unlisted people (TMDB people use tmdb_person_id).
    op.execute(
        "CREATE UNIQUE INDEX uq_people_unlisted_name "
        "ON people (normalized_name) WHERE tmdb_person_id IS NULL"
    )

    op.create_table(
        "film_credits",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column(
            "film_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("films.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "person_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("people.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("job_title", sa.Text(), nullable=True),
        sa.Column("character_name", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "role IN ("
            "'director', 'writer', 'producer', 'cinematographer', 'lighting', 'camera', "
            "'editor', 'colorist', 'sound', 'composer', 'production_design', 'costume', "
            "'vfx', 'cast', 'other'"
            ")",
            name="role_valid",
        ),
    )
    op.create_index("ix_film_credits_film_id", "film_credits", ["film_id"])
    op.create_index("ix_film_credits_person_id", "film_credits", ["person_id"])
    # COALESCE treats NULL job_title / character_name as '' because Postgres considers
    # NULL != NULL, which would otherwise allow duplicate credit rows on re-import.
    op.execute(
        "CREATE UNIQUE INDEX uq_film_credits_canonical "
        "ON film_credits ("
        "film_id, person_id, role, COALESCE(job_title, ''), COALESCE(character_name, '')"
        ")"
    )

    op.create_table(
        "scene_notes",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column("slug", sa.Text(), nullable=False, unique=True),
        sa.Column(
            "film_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("films.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("department", sa.Text(), nullable=False),
        sa.Column("problem", sa.Text(), nullable=False),
        sa.Column("failed_attempt", sa.Text(), nullable=False),
        sa.Column("fix", sa.Text(), nullable=False),
        sa.Column("lesson", sa.Text(), nullable=False),
        sa.Column("tags", postgresql.ARRAY(sa.Text()), nullable=False, server_default="{}"),
        sa.Column("quotes_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("media_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("raw_transcript", sa.Text(), nullable=False, server_default=""),
        sa.Column("source_type", sa.Text(), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False, server_default="draft"),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "department IN ("
            "'directing', 'writing', 'production', 'camera', 'lighting', "
            "'production_design', 'costume', 'editing', 'color', 'sound', "
            "'music', 'vfx', 'budget'"
            ")",
            name="department_valid",
        ),
        sa.CheckConstraint(
            "source_type IN ('url', 'audio', 'text')",
            name="source_type_valid",
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'in_review', 'published')",
            name="status_valid",
        ),
    )
    op.create_index("ix_scene_notes_film_id", "scene_notes", ["film_id"])
    op.create_index("ix_scene_notes_department_status", "scene_notes", ["department", "status"])
    # Partial index keeps Browse queries fast by indexing only published notes.
    op.execute(
        "CREATE INDEX ix_scene_notes_published_dept_date "
        "ON scene_notes (department, published_at DESC) WHERE status = 'published'"
    )
    # GIN index speeds up array containment lookups (e.g. tags @> '{one-lamp}').
    op.execute("CREATE INDEX ix_scene_notes_tags_gin ON scene_notes USING gin (tags)")

    op.create_table(
        "note_search_index",
        sa.Column("id", sa.Uuid(as_uuid=False), primary_key=True),
        sa.Column(
            "scene_note_id",
            sa.Uuid(as_uuid=False),
            sa.ForeignKey("scene_notes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("chunk_kind", sa.Text(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("start_ms", sa.Integer(), nullable=True),
        sa.Column("tsv", postgresql.TSVECTOR(), nullable=True),
        sa.Column("embedding", Vector(768), nullable=True),
        sa.CheckConstraint(
            "chunk_kind IN ('problem', 'failed_attempt', 'fix', 'lesson', 'quote')",
            name="chunk_kind_valid",
        ),
    )
    op.create_index("ix_note_search_index_scene_note_id", "note_search_index", ["scene_note_id"])
    # GIN accelerates full-text keyword search; HNSW accelerates fast cosine vector search.
    op.execute("CREATE INDEX ix_note_search_index_tsv_gin ON note_search_index USING gin (tsv)")
    op.execute(
        "CREATE INDEX ix_note_search_index_embedding_hnsw "
        "ON note_search_index USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    op.drop_table("note_search_index")
    op.drop_table("scene_notes")
    op.drop_table("film_credits")
    op.drop_table("people")
    op.drop_table("films")
