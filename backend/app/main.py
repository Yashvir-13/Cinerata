"""FastAPI application factory, CORS setup, lifespan HTTP pool, and error handler."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.deps import build_default_services
from app.api.routes import lookup, notes, search, uploads
from app.config import get_settings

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

    app.include_router(lookup.router)
    app.include_router(uploads.router)
    app.include_router(notes.router)
    app.include_router(search.router)
    return app


app = create_app()
