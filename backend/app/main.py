"""FastAPI application factory, CORS setup, lifespan HTTP pool, and error handler."""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import build_default_services
from app.api.routes import lookup, notes, search, uploads
from app.config import get_settings
from app.db.session import get_db_session

logger = logging.getLogger(__name__)


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    async with httpx.AsyncClient() as http_client:
        app.state.services = build_default_services(settings, http_client)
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

    @app.middleware("http")
    async def _security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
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
    app.include_router(search.router)
    return app


app = create_app()
