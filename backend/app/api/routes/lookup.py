"""Canonical Film and People autocomplete lookup routes."""

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AppServices, get_services
from app.db.session import get_db_session
from app.services.tmdb import MergedLookupService

router = APIRouter(prefix="/api/lookup", tags=["lookup"])


@router.get("/films")
async def lookup_films(
    q: str = Query(default="", max_length=200),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Return local canonical film matches first, merged with TMDB results."""
    return await MergedLookupService(services.tmdb_lookup).search_films(session, q)


@router.get("/people")
async def lookup_people(
    q: str = Query(default="", max_length=200),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Return local canonical people first, merged with TMDB person results."""
    return await MergedLookupService(services.tmdb_lookup).search_people(session, q)


@router.get("/films/{tmdb_id}/credits")
async def lookup_film_credits(
    tmdb_id: int,
    services: AppServices = Depends(get_services),  # noqa: B008
) -> dict[str, Any]:
    """Fetch suggested crew and cast credits for a TMDB film ID."""
    return await MergedLookupService(services.tmdb_lookup).get_film_credits(tmdb_id)
