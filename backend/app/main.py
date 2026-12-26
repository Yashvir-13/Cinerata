"""FastAPI application factory, CORS setup, lifespan HTTP pool, and error handler."""

import asyncio
import logging
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AsyncExitStack, asynccontextmanager
from typing import Any

# psycopg async requires SelectorEventLoop on Windows (uvicorn defaults to ProactorEventLoop).
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import build_default_services
from app.api.routes import community, lookup, notes, search, uploads
from app.config import get_settings
from app.db.session import get_db_session

logger = logging.getLogger(__name__)


def _to_psycopg_dsn(database_url: str) -> str:
    """Convert SQLAlchemy asyncpg DSN into a plain psycopg PostgreSQL URL."""
    if database_url.startswith("postgresql+asyncpg://"):
        return "postgresql://" + database_url.removeprefix("postgresql+asyncpg://")
    return database_url


async def _init_postgres_checkpointer(
    database_url: str,
    stack: AsyncExitStack,
) -> BaseCheckpointSaver[Any]:
    """Create a Postgres-backed LangGraph checkpointer with safe fallback to MemorySaver."""
    if not database_url.startswith(("postgresql://", "postgresql+asyncpg://")):
        return MemorySaver()

    if sys.platform == "win32" and isinstance(
        asyncio.get_running_loop(), asyncio.ProactorEventLoop
    ):
        logger.warning(
            "ProactorEventLoop detected on Windows; psycopg async requires SelectorEventLoop. "
            "Falling back to in-memory checkpointer."
        )
        return MemorySaver()

    dsn = _to_psycopg_dsn(database_url)
    try:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        from psycopg import AsyncConnection
        from psycopg.rows import dict_row
        from psycopg_pool import AsyncConnectionPool

        # prepare_threshold=0 keeps psycopg compatible with PgBouncer/Supabase poolers;
        # row_factory=dict_row is required by AsyncPostgresSaver.
        # Set min_size explicitly: psycopg_pool defaults min_size=4, which fails if max_size<4.
        pool: AsyncConnectionPool[AsyncConnection[dict[str, Any]]] = AsyncConnectionPool(
            conninfo=dsn,
            min_size=1,
            max_size=2,
            open=False,
            kwargs={
                "autocommit": True,
                "prepare_threshold": 0,
                "row_factory": dict_row,
            },
        )
        await pool.open(wait=True, timeout=10.0)
        stack.push_async_callback(pool.close)
        saver = AsyncPostgresSaver(pool)
        await saver.setup()
        return saver
    except Exception:
        logger.warning(
            "AsyncPostgresSaver setup failed; falling back to in-memory checkpointer.",
            exc_info=True,
        )
        return MemorySaver()


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    async with AsyncExitStack() as stack:
        http_client = await stack.enter_async_context(httpx.AsyncClient())
        checkpointer = await _init_postgres_checkpointer(settings.database_url, stack)
        services = build_default_services(
            settings,
            http_client,
            checkpointer=checkpointer,
        )
        app.state.services = services
        if services.intake_worker is not None:
            await services.intake_worker.start()
            stack.push_async_callback(services.intake_worker.stop)
        yield


def create_app() -> FastAPI:
    """Create and configure the Cinerata FastAPI app."""
    settings = get_settings()
    app = FastAPI(title="Cinerata API", version="0.1.0", lifespan=_lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    _PRIVATE_PREFIXES = (
        "/api/me",
        "/api/account",
        "/api/corrections",
        "/api/queue",
        "/api/submissions",
        "/api/uploads",
        "/api/notes/mine",
        "/api/notes/id/",
    )

    @app.middleware("http")
    async def _security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        # Never let shared caches store auth-scoped responses.
        if request.url.path.startswith(_PRIVATE_PREFIXES):
            response.headers.setdefault("Cache-Control", "private, no-store")
        return response

    @app.exception_handler(Exception)
    async def _unhandled_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Something went wrong on our side. Please try again."},
        )

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/ready", tags=["health"])
    async def ready(
        session: AsyncSession = Depends(get_db_session),  # noqa: B008
    ) -> JSONResponse:
        # Separate readiness from /health so hosts do not crash-restart the app
        # when Postgres briefly blips; /ready verifies real database connectivity.
        try:
            await session.execute(text("SELECT 1"))
        except Exception:
            logger.warning("Readiness check failed: database unreachable.", exc_info=True)
            return JSONResponse(
                status_code=503,
                content={"status": "unavailable", "detail": "Database is not reachable right now."},
            )
        return JSONResponse(status_code=200, content={"status": "ready"})

    app.include_router(lookup.router)
    app.include_router(uploads.router)
    app.include_router(notes.router)
    app.include_router(community.router)
    app.include_router(search.router)
    return app


app = create_app()
