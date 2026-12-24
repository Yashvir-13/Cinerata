"""Shared bounded-retry helper for external cloud API calls."""

import asyncio
from collections.abc import Callable

import httpx

RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


async def request_with_retry(
    *,
    send: Callable[[httpx.AsyncClient], "asyncio.Future[httpx.Response] | object"],
    http_client: httpx.AsyncClient | None,
    max_retries: int,
    retry_delay_s: float,
    error_factory: Callable[[str], Exception],
    unavailable_message: str,
) -> httpx.Response:
    """Run an async HTTP call with bounded retries on transient rate limits and outages."""
    # This helper keeps retry policy identical across external cloud clients:
    # retry 429/5xx/network drops a few times, fail immediately on 4xx client errors.
    last_error: Exception | None = None

    for attempt in range(max_retries + 1):
        try:
            if http_client is not None:
                coro = send(http_client)
                response: httpx.Response = await coro  # type: ignore[misc]
            else:
                async with httpx.AsyncClient() as client:
                    coro = send(client)
                    response = await coro  # type: ignore[misc]

            if response.status_code in RETRYABLE_STATUS_CODES:
                last_error = error_factory(f"Upstream returned HTTP {response.status_code}.")
            elif response.status_code >= 400:
                raise error_factory(unavailable_message)
            else:
                return response
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            last_error = exc

        if attempt < max_retries and retry_delay_s > 0:
            await asyncio.sleep(retry_delay_s * (attempt + 1))

    raise error_factory(unavailable_message) from last_error
