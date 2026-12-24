"""Lightweight sliding-window rate limiter to protect external API quotas."""

import time
from collections import deque
from collections.abc import Awaitable, Callable

from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """In-memory per-key sliding-window counter (swap for Redis/Upstash at multi-instance scale)."""

    def __init__(self, *, max_requests: int, window_seconds: float) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        bucket = self._hits.setdefault(key, deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= self._max_requests:
            return False
        bucket.append(now)
        return True


def make_rate_limit_dependency(
    *,
    name: str,
    max_requests: int,
    window_seconds: float = 60.0,
) -> Callable[[Request], Awaitable[None]]:
    """Return a FastAPI dependency that returns 429 when a client exceeds the quota."""
    limiter = SlidingWindowRateLimiter(
        max_requests=max_requests,
        window_seconds=window_seconds,
    )

    async def _check(request: Request) -> None:
        client_host = request.client.host if request.client is not None else "unknown"
        key = f"{name}:{client_host}"
        if not limiter.allow(key):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests right now. Please wait a moment and try again.",
                headers={"Retry-After": str(int(window_seconds))},
            )

    return _check
