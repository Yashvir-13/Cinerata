"""TMDB API client and merged local + TMDB autocomplete lookup service."""

import asyncio
import time
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Film, Person
from app.db.repositories import normalize_name
from app.domain.enums.credit_role import CreditRole
from app.services.providers import LookupProtocol

_TMDB_BASE_URL = "https://api.themoviedb.org/3"
_TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p"
_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}

# Maps common TMDB crew job titles into SceneNotes' filterable CreditRole buckets.
# The exact TMDB string is always kept separately in `job_title` so credits never lose detail.
_JOB_TO_ROLE: dict[str, CreditRole] = {
    "director": CreditRole.DIRECTOR,
    "co-director": CreditRole.DIRECTOR,
    "assistant director": CreditRole.DIRECTOR,
    "first assistant director": CreditRole.DIRECTOR,
    "screenplay": CreditRole.WRITER,
    "writer": CreditRole.WRITER,
    "story": CreditRole.WRITER,
    "dialogue": CreditRole.WRITER,
    "producer": CreditRole.PRODUCER,
    "executive producer": CreditRole.PRODUCER,
    "line producer": CreditRole.PRODUCER,
    "co-producer": CreditRole.PRODUCER,
    "director of photography": CreditRole.CINEMATOGRAPHER,
    "cinematographer": CreditRole.CINEMATOGRAPHER,
    "gaffer": CreditRole.LIGHTING,
    "key grip": CreditRole.LIGHTING,
    "best boy electric": CreditRole.LIGHTING,
    "lighting technician": CreditRole.LIGHTING,
    "camera operator": CreditRole.CAMERA,
    "focus puller": CreditRole.CAMERA,
    "first assistant camera": CreditRole.CAMERA,
    "steadicam operator": CreditRole.CAMERA,
    "editor": CreditRole.EDITOR,
    "film editor": CreditRole.EDITOR,
    "assistant editor": CreditRole.EDITOR,
    "colorist": CreditRole.COLORIST,
    "digital intermediate colorist": CreditRole.COLORIST,
    "sound": CreditRole.SOUND,
    "sound designer": CreditRole.SOUND,
    "supervising sound editor": CreditRole.SOUND,
    "production sound mixer": CreditRole.SOUND,
    "sound mixer": CreditRole.SOUND,
    "re-recording mixer": CreditRole.SOUND,
    "foley artist": CreditRole.SOUND,
    "boom operator": CreditRole.SOUND,
    "original music composer": CreditRole.COMPOSER,
    "composer": CreditRole.COMPOSER,
    "music supervisor": CreditRole.COMPOSER,
    "production design": CreditRole.PRODUCTION_DESIGN,
    "art direction": CreditRole.PRODUCTION_DESIGN,
    "set decoration": CreditRole.PRODUCTION_DESIGN,
    "costume design": CreditRole.COSTUME,
    "costume designer": CreditRole.COSTUME,
    "makeup artist": CreditRole.COSTUME,
    "visual effects supervisor": CreditRole.VFX,
    "visual effects": CreditRole.VFX,
    "vfx supervisor": CreditRole.VFX,
    "compositor": CreditRole.VFX,
}


class TmdbUnavailableError(RuntimeError):
    """Raised when TMDB fails after bounded retries or returns a fatal HTTP error."""


class TmdbNotConfiguredError(TmdbUnavailableError):
    """Raised when TMDB_API_KEY is missing so callers can show a clear message."""


def map_tmdb_job_to_role(job: str) -> CreditRole:
    """Convert a TMDB crew job label into our canonical CreditRole bucket."""
    return _JOB_TO_ROLE.get(job.strip().lower(), CreditRole.OTHER)


def _extract_year(release_date: str | None) -> int | None:
    if not release_date or len(release_date) < 4:
        return None
    year_part = release_date[:4]
    return int(year_part) if year_part.isdigit() else None


def _image_url(path: str | None, size: str) -> str | None:
    return f"{_TMDB_IMAGE_BASE}/{size}{path}" if path else None


class TmdbLookupClient:
    """Thin async TMDB client with a 5-minute in-memory TTL cache and bounded retries."""

    def __init__(
        self,
        *,
        api_key: str,
        http_client: httpx.AsyncClient | None = None,
        ttl_seconds: float = 300.0,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
    ) -> None:
        self._api_key = api_key
        self._http_client = http_client
        self._ttl_seconds = ttl_seconds
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s
        # Simple in-memory cache: key -> (expires_at_monotonic, payload).
        # Why: autocomplete fires on every pause while typing; caching cuts API calls and latency.
        self._cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

    def _get_cached(self, key: str) -> list[dict[str, Any]] | None:
        entry = self._cache.get(key)
        if entry is None:
            return None
        expires_at, data = entry
        if time.monotonic() >= expires_at:
            self._cache.pop(key, None)
            return None
        return data

    def _set_cached(self, key: str, data: list[dict[str, Any]]) -> None:
        self._cache[key] = (time.monotonic() + self._ttl_seconds, data)

    async def _get_json(self, path: str, params: dict[str, str] | None = None) -> dict[str, Any]:
        if not self._api_key:
            raise TmdbNotConfiguredError("TMDB API key not configured")

        query_params = {"api_key": self._api_key}
        if params:
            query_params.update(params)

        url = f"{_TMDB_BASE_URL}{path}"
        last_error: Exception | None = None

        # Bounded retry: only retry transient failures (429, 5xx, timeouts, network drops).
        # Client errors like 401 (bad key) or 404 (unknown ID) fail right away without retrying.
        for attempt in range(self._max_retries + 1):
            try:
                if self._http_client is not None:
                    response = await self._http_client.get(url, params=query_params, timeout=5.0)
                else:
                    async with httpx.AsyncClient() as client:
                        response = await client.get(url, params=query_params, timeout=5.0)

                if response.status_code in _RETRYABLE_STATUS_CODES:
                    last_error = TmdbUnavailableError(f"TMDB returned HTTP {response.status_code}.")
                elif response.status_code >= 400:
                    raise TmdbUnavailableError(f"TMDB returned HTTP {response.status_code}.")
                else:
                    payload: dict[str, Any] = response.json()
                    return payload
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = exc

            if attempt < self._max_retries and self._retry_delay_s > 0:
                await asyncio.sleep(self._retry_delay_s * (attempt + 1))

        raise TmdbUnavailableError("TMDB temporarily unavailable") from last_error

    async def search_films(self, query: str) -> list[dict[str, Any]]:
        clean = query.strip()
        if not clean:
            return []

        cache_key = f"film:{clean.lower()}"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        payload = await self._get_json("/search/movie", {"query": clean})
        items: list[dict[str, Any]] = []
        for raw in payload.get("results", [])[:10]:
            items.append(
                {
                    "tmdb_id": raw.get("id"),
                    "title": raw.get("title") or "",
                    "year": _extract_year(raw.get("release_date")),
                    "poster_url": _image_url(raw.get("poster_path"), "w342"),
                    "source": "tmdb",
                }
            )
        self._set_cached(cache_key, items)
        return items

    async def search_people(self, query: str) -> list[dict[str, Any]]:
        clean = query.strip()
        if not clean:
            return []

        cache_key = f"person:{clean.lower()}"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        payload = await self._get_json("/search/person", {"query": clean})
        items: list[dict[str, Any]] = []
        for raw in payload.get("results", [])[:10]:
            items.append(
                {
                    "tmdb_person_id": raw.get("id"),
                    "name": raw.get("name") or "",
                    "profile_url": _image_url(raw.get("profile_path"), "w185"),
                    "source": "tmdb",
                }
            )
        self._set_cached(cache_key, items)
        return items

    async def get_film_credits(self, tmdb_id: int) -> list[dict[str, Any]]:
        cache_key = f"credits:{tmdb_id}"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        payload = await self._get_json(f"/movie/{tmdb_id}/credits")
        items: list[dict[str, Any]] = []

        for member in payload.get("crew", []):
            job = str(member.get("job") or "")
            items.append(
                {
                    "tmdb_person_id": member.get("id"),
                    "name": member.get("name") or "",
                    "role": map_tmdb_job_to_role(job).value,
                    "job_title": job or None,
                    "character_name": None,
                    "profile_url": _image_url(member.get("profile_path"), "w185"),
                }
            )

        for member in payload.get("cast", [])[:25]:
            items.append(
                {
                    "tmdb_person_id": member.get("id"),
                    "name": member.get("name") or "",
                    "role": CreditRole.CAST.value,
                    "job_title": "Cast",
                    "character_name": member.get("character"),
                    "profile_url": _image_url(member.get("profile_path"), "w185"),
                }
            )

        self._set_cached(cache_key, items)
        return items


class MergedLookupService:
    """Combines local canonical DB matches with TMDB results, degrading gracefully on outage."""

    def __init__(self, tmdb_client: LookupProtocol) -> None:
        self._tmdb = tmdb_client

    async def search_films(self, session: AsyncSession, query: str) -> dict[str, Any]:
        clean = query.strip()
        if not clean:
            return {"items": [], "source_warning": None}

        # Guard against punctuation-only queries (e.g. "!!!") where normalize_name returns "".
        # Without this check, SQL `.contains("")` would return every row in Postgres.
        norm_q = normalize_name(clean)
        local_rows = (
            (
                await session.execute(
                    select(Film).where(Film.normalized_title.contains(norm_q)).limit(10)
                )
            ).scalars().all()
            if norm_q
            else []
        )

        items: list[dict[str, Any]] = [
            {
                "id": row.id,
                "tmdb_id": row.tmdb_id,
                "title": row.title,
                "year": row.year,
                "poster_url": row.poster_url,
                "budget_tier": row.budget_tier,
                "source": "local",
            }
            for row in local_rows
        ]
        # Track TMDB IDs already present locally so the same film never appears twice.
        seen_tmdb_ids = {row.tmdb_id for row in local_rows if row.tmdb_id is not None}

        source_warning: str | None = None
        try:
            remote_items = await self._tmdb.search_films(clean)
            for remote in remote_items:
                tmdb_id = remote.get("tmdb_id")
                if tmdb_id is not None and tmdb_id in seen_tmdb_ids:
                    continue
                items.append(remote)
        except TmdbNotConfiguredError:
            source_warning = "TMDB API key not configured"
        except TmdbUnavailableError:
            # AP graceful degradation: never break the Submit form when TMDB is rate-limited/down.
            source_warning = "TMDB temporarily unavailable"

        return {"items": items, "source_warning": source_warning}

    async def search_people(self, session: AsyncSession, query: str) -> dict[str, Any]:
        clean = query.strip()
        if not clean:
            return {"items": [], "source_warning": None}

        norm_q = normalize_name(clean)
        local_rows = (
            (
                await session.execute(
                    select(Person).where(Person.normalized_name.contains(norm_q)).limit(10)
                )
            ).scalars().all()
            if norm_q
            else []
        )

        items: list[dict[str, Any]] = [
            {
                "id": row.id,
                "tmdb_person_id": row.tmdb_person_id,
                "name": row.name,
                "profile_url": row.profile_url,
                "source": "local",
            }
            for row in local_rows
        ]
        seen_tmdb_ids = {
            row.tmdb_person_id for row in local_rows if row.tmdb_person_id is not None
        }

        source_warning: str | None = None
        try:
            remote_items = await self._tmdb.search_people(clean)
            for remote in remote_items:
                tmdb_person_id = remote.get("tmdb_person_id")
                if tmdb_person_id is not None and tmdb_person_id in seen_tmdb_ids:
                    continue
                items.append(remote)
        except TmdbNotConfiguredError:
            source_warning = "TMDB API key not configured"
        except TmdbUnavailableError:
            source_warning = "TMDB temporarily unavailable"

        return {"items": items, "source_warning": source_warning}

    async def get_film_credits(self, tmdb_id: int) -> dict[str, Any]:
        try:
            items = await self._tmdb.get_film_credits(tmdb_id)
            return {"items": items, "source_warning": None}
        except TmdbNotConfiguredError:
            return {"items": [], "source_warning": "TMDB API key not configured"}
        except TmdbUnavailableError:
            return {"items": [], "source_warning": "TMDB temporarily unavailable"}
