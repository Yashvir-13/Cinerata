"""Shared SQLAlchemy base, metadata naming convention, and dialect-aware column types."""

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from pgvector.sqlalchemy import Vector
from sqlalchemy import JSON, MetaData, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.types import TypeDecorator

# Gives every index, unique rule, check rule, and foreign key a predictable name.
# Why: makes database migrations (Alembic) safe and easy to read instead of random Postgres names.
NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# Number of numbers in each Gemini text embedding vector.
# Must match the embedding model output length stored in Postgres (pgvector).
EMBEDDING_DIMENSIONS = 768


def new_uuid() -> str:
    """Generate a string UUID primary key."""
    # Each row gets a unique ID in Python (works identically on Postgres and SQLite).
    return str(uuid4())


def utc_now() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    # Always store times in UTC so sorting and display never break across time zones.
    return datetime.now(UTC)


class Base(DeclarativeBase):
    """Declarative base shared by all SceneNotes ORM models."""

    # Every model class (Film, Person, SceneNote, etc.) inherits from Base.
    # That puts all tables into one registry so Alembic knows what tables exist.
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


# --- Dialect-aware column types below ---
# Why these 4 classes exist:
# - In production (Supabase), we use real Postgres types (JSONB, text[], vector, tsvector).
# - In fast local tests (`pytest`), we use an in-memory SQLite database so no server is needed.
# - SQLite does not know Postgres-only types like `JSONB` or `pgvector`.
# - Each `TypeDecorator` automatically picks the right column type depending on the database.


class JSONBType(TypeDecorator[list[dict[str, Any]]]):
    """JSONB on Postgres; plain JSON on SQLite for fast unit tests."""

    impl = JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        # Used for `quotes_json` and `media_json` inside a Scene Note.
        if dialect.name == "postgresql":
            return dialect.type_descriptor(JSONB())
        return dialect.type_descriptor(JSON())


class StringArrayType(TypeDecorator[list[str]]):
    """text[] on Postgres; JSON list on SQLite for unit tests."""

    impl = JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        # Used for `tags` (e.g. ["one-lamp", "night"]).
        if dialect.name == "postgresql":
            return dialect.type_descriptor(ARRAY(Text()))
        return dialect.type_descriptor(JSON())


class EmbeddingType(TypeDecorator[list[float]]):
    """pgvector(768) on Postgres; JSON float list on SQLite for unit tests."""

    impl = JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        # Used for meaning-based search vectors in `note_search_index`.
        if dialect.name == "postgresql":
            return dialect.type_descriptor(Vector(EMBEDDING_DIMENSIONS))
        return dialect.type_descriptor(JSON())


class TSVectorType(TypeDecorator[str]):
    """tsvector on Postgres; text on SQLite for unit tests."""

    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        # Used for fast keyword full-text search in `note_search_index`.
        if dialect.name == "postgresql":
            return dialect.type_descriptor(TSVECTOR())
        return dialect.type_descriptor(Text())
