"""Best-effort Next.js Data Cache revalidation after committed database changes."""

import logging
from collections.abc import Sequence

import httpx

logger = logging.getLogger(__name__)


async def revalidate_frontend(
    *,
    frontend_url: str,
    revalidate_secret: str,
    http_client: httpx.AsyncClient | None = None,
    tags: Sequence[str] = (),
    paths: Sequence[str] = (),
) -> None:
    """Ask Next.js to bust cached SSR tags/paths after a Postgres commit.

    Never raises: a transient frontend blip must never roll back or break a saved mutation.
    """
    secret = revalidate_secret.strip()
    base = frontend_url.strip().rstrip("/")
    if not secret or not base or (not tags and not paths):
        return

    endpoint = f"{base}/api/revalidate"
    headers = {"x-revalidate-secret": secret, "Content-Type": "application/json"}
    body = {"tags": list(dict.fromkeys(tags)), "paths": list(dict.fromkeys(paths))}

    try:
        if http_client is not None and not http_client.is_closed:
            response = await http_client.post(endpoint, headers=headers, json=body, timeout=3.0)
        else:
            async with httpx.AsyncClient() as client:
                response = await client.post(endpoint, headers=headers, json=body, timeout=3.0)
        if response.status_code >= 400:
            logger.warning(
                "Frontend revalidation returned HTTP %s: %s",
                response.status_code,
                response.text[:200],
            )
    except Exception:
        logger.warning("Frontend revalidation request failed.", exc_info=True)
