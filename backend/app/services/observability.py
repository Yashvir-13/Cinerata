"""Lightweight, best-effort Langfuse Cloud tracing over HTTP."""

import asyncio
import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)

TraceCallback = Callable[[dict[str, Any]], None]


def _utc_iso() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def build_langfuse_ingestion_batch(event: dict[str, Any]) -> dict[str, Any]:
    """Build a Langfuse `/api/public/ingestion` trace + generation payload."""
    trace_id = str(uuid4())
    generation_id = str(uuid4())
    now_iso = _utc_iso()
    latency_ms = int(event.get("latency_ms") or 0)
    end_iso = _utc_iso()
    model = str(event.get("model") or "gemini-2.5-flash")

    usage: dict[str, int] = {}
    if isinstance(event.get("prompt_tokens"), int):
        usage["input"] = int(event["prompt_tokens"])
    if isinstance(event.get("completion_tokens"), int):
        usage["output"] = int(event["completion_tokens"])
    if isinstance(event.get("total_tokens"), int):
        usage["total"] = int(event["total_tokens"])

    trace_name = str(event.get("trace_name") or "scene_note_draft")
    metadata: dict[str, Any] = {
        "provider": event.get("provider", "gemini"),
        "latency_ms": latency_ms,
        "is_retry": bool(event.get("is_retry", False)),
        "quote_count": int(event.get("quote_count") or 0),
    }
    if "verified_quote_count" in event:
        metadata["verified_quote_count"] = int(event["verified_quote_count"])
    if "mismatched_quote_count" in event:
        metadata["mismatched_quote_count"] = int(event["mismatched_quote_count"])

    generation_body: dict[str, Any] = {
        "id": generation_id,
        "traceId": trace_id,
        "name": trace_name,
        "model": model,
        "startTime": now_iso,
        "endTime": end_iso,
        "metadata": metadata,
    }
    if usage:
        generation_body["usage"] = usage

    return {
        "batch": [
            {
                "id": str(uuid4()),
                "type": "trace-create",
                "timestamp": now_iso,
                "body": {
                    "id": trace_id,
                    "name": trace_name,
                    "timestamp": now_iso,
                    "metadata": metadata,
                },
            },
            {
                "id": str(uuid4()),
                "type": "generation-create",
                "timestamp": now_iso,
                "body": generation_body,
            },
        ]
    }


def make_langfuse_trace_callback(
    settings: Settings,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> TraceCallback | None:
    """Return a non-blocking Langfuse callback when keys exist, or None otherwise.

    Using a thin httpx ingestion call keeps dependencies small and guarantees tracing
    can never slow down or break user-facing drafting requests.
    """
    public_key = settings.langfuse_public_key.strip()
    secret_key = settings.langfuse_secret_key.strip()
    host = settings.langfuse_host.strip().rstrip("/") or "https://cloud.langfuse.com"

    if not public_key or not secret_key:
        return None

    endpoint = f"{host}/api/public/ingestion"
    auth = (public_key, secret_key)
    # Retain strong refs so fire-and-forget tasks are not garbage-collected mid-flight.
    pending_tasks: set[asyncio.Task[None]] = set()

    async def _send(payload: dict[str, Any]) -> None:
        try:
            if http_client is not None and not http_client.is_closed:
                response = await http_client.post(endpoint, auth=auth, json=payload, timeout=5.0)
            else:
                async with httpx.AsyncClient() as client:
                    response = await client.post(endpoint, auth=auth, json=payload, timeout=5.0)
            if response.status_code >= 400:
                logger.warning("Langfuse ingestion returned HTTP %s.", response.status_code)
        except Exception:
            logger.warning("Langfuse ingestion request failed.", exc_info=True)

    def _callback(event: dict[str, Any]) -> None:
        payload = build_langfuse_ingestion_batch(event)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(_send(payload))
        pending_tasks.add(task)
        task.add_done_callback(pending_tasks.discard)

    return _callback
