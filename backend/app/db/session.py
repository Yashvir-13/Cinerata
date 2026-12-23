"""Async SQLAlchemy engine and session factory."""

from collections.abc import AsyncIterator
from functools import lru_cache

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings


# lru_cache keeps one shared connection pool instead of creating a new pool per request.
@lru_cache(maxsize=1)
def get_engine() -> AsyncEngine:
    """Create and cache the async database engine."""
    settings = get_settings()
    # pool_pre_ping checks dead connections before reusing them (avoids idle-timeout errors).
    return create_async_engine(settings.database_url, pool_pre_ping=True)


@lru_cache(maxsize=1)
def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Create and cache the async session maker."""
    # expire_on_commit=False lets us read fields like `note.id` after commit without extra queries.
    return async_sessionmaker(get_engine(), expire_on_commit=False)


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding a scoped AsyncSession."""
    factory = get_session_factory()
    async with factory() as session:
        yield session
