"""Lightweight, best-effort Langfuse Cloud v4 tracing over OTLP/HTTP JSON."""

import asyncio
import hashlib
import json
import logging
import re
import time
from collections.abc import Callable
from typing import Any
from uuid import uuid4

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)

TraceCallback = Callable[[dict[str, Any]], None]

_MAX_FIELD_CHARS = 8_000
_MAX_ATTR_CHARS = 12_000
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_BEARER_RE = re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]{8,}")
_SECRET_TOKEN_RE = re.compile(r"\b(?:sk-lf-|sk-|AIza|sb_secret_)[A-Za-z0-9_-]{8,}\b")


def _to_otel_trace_id(raw_id: str | None) -> str:
    """Return a 32-char lowercase hex OTLP traceId deterministically from any thread/note ID."""
    if raw_id:
        stripped = raw_id.strip().replace("-", "").lower()
        if len(stripped) == 32 and all(ch in "0123456789abcdef" for ch in stripped):
            return stripped
        return hashlib.sha256(raw_id.encode("utf-8")).hexdigest()[:32]
    return uuid4().hex


def _to_otel_span_id() -> str:
    """Return a 16-char lowercase hex OTLP spanId."""
    return uuid4().hex[:16]


def _otel_attr(key: str, value: Any) -> dict[str, Any]:
    if isinstance(value, bool):
        return {"key": key, "value": {"boolValue": value}}
    if isinstance(value, int):
        return {"key": key, "value": {"intValue": str(value)}}
    if isinstance(value, float):
        return {"key": key, "value": {"doubleValue": value}}
    return {"key": key, "value": {"stringValue": str(value)}}


def _redact_and_truncate(value: Any, *, max_chars: int = _MAX_FIELD_CHARS) -> Any:
    """Redact emails/tokens and truncate long inner strings while keeping JSON valid."""
    if isinstance(value, str):
        cleaned = _SECRET_TOKEN_RE.sub("[REDACTED_TOKEN]", value)
        cleaned = _BEARER_RE.sub("Bearer [REDACTED]", cleaned)
        cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
        if len(cleaned) > max_chars:
            omitted = len(cleaned) - max_chars
            return f"{cleaned[:max_chars]}...[truncated {omitted} chars]"
        return cleaned
    if isinstance(value, dict):
        return {str(k): _redact_and_truncate(v, max_chars=max_chars) for k, v in value.items()}
    if isinstance(value, list):
        return [_redact_and_truncate(item, max_chars=max_chars) for item in value[:40]]
    return value


def _serialize_io(value: Any) -> str:
    """Serialize trace input/output into a bounded, valid JSON string for Langfuse v4."""
    safe = _redact_and_truncate(value, max_chars=_MAX_FIELD_CHARS)
    encoded = json.dumps(safe, ensure_ascii=False, default=str)
    if len(encoded) <= _MAX_ATTR_CHARS:
        return encoded
    # Re-encode a compact wrapper if nested structure still exceeds attribute ceiling.
    return json.dumps(
        {
            "truncated": True,
            "original_chars": len(encoded),
            "preview": encoded[: _MAX_ATTR_CHARS - 120],
        },
        ensure_ascii=False,
    )


def build_langfuse_otlp_payload(
    event: dict[str, Any],
    *,
    capture_content: bool = True,
) -> dict[str, Any]:
    """Build a Langfuse v4 `/api/public/otel/v1/traces` OTLP/JSON span payload."""
    trace_id = _to_otel_trace_id(
        str(event["trace_id"]) if event.get("trace_id") is not None else None
    )
    span_id = _to_otel_span_id()
    latency_ms = max(0, int(event.get("latency_ms") or 0))
    end_ns = time.time_ns()
    start_ns = max(0, end_ns - latency_ms * 1_000_000)

    event_kind = str(event.get("event_type") or "generation")
    name = str(event.get("name") or event.get("trace_name") or "scene_note_draft")
    root_name = str(event.get("root_name") or name)
    model = str(event.get("model") or "gemini-3.5-flash-lite")
    response_model = str(event.get("response_model") or model)
    level = str(event.get("level") or ("ERROR" if event.get("error") else "DEFAULT"))
    status_message = event.get("status_message") or event.get("error")

    attrs: list[dict[str, Any]] = [
        _otel_attr("langfuse.trace.name", root_name),
        _otel_attr("langfuse.observation.type", "span" if event_kind == "span" else "generation"),
        _otel_attr("langfuse.observation.level", level),
        _otel_attr("cinerata.provider", event.get("provider", "gemini")),
        _otel_attr("cinerata.latency_ms", latency_ms),
        _otel_attr("cinerata.is_retry", bool(event.get("is_retry", False))),
        _otel_attr("cinerata.quote_count", int(event.get("quote_count") or 0)),
    ]

    if event_kind != "span":
        attrs.append(_otel_attr("gen_ai.operation.name", "generate_content"))
        attrs.append(_otel_attr("gen_ai.request.model", model))
        attrs.append(_otel_attr("gen_ai.response.model", response_model))
        attrs.append(_otel_attr("langfuse.observation.model.name", response_model))
        attrs.append(_otel_attr("gen_ai.provider.name", str(event.get("provider", "gemini"))))
        if isinstance(event.get("prompt_tokens"), int):
            attrs.append(_otel_attr("gen_ai.usage.input_tokens", int(event["prompt_tokens"])))
        if isinstance(event.get("completion_tokens"), int):
            attrs.append(_otel_attr("gen_ai.usage.output_tokens", int(event["completion_tokens"])))
        if isinstance(event.get("total_tokens"), int):
            attrs.append(_otel_attr("gen_ai.usage.total_tokens", int(event["total_tokens"])))

    if capture_content:
        if "input" in event and event["input"] is not None:
            attrs.append(_otel_attr("langfuse.observation.input", _serialize_io(event["input"])))
        if "output" in event and event["output"] is not None:
            attrs.append(_otel_attr("langfuse.observation.output", _serialize_io(event["output"])))

    for key in (
        "mode",
        "source_type",
        "status",
        "thread_id",
        "error",
        "verified_quote_count",
        "mismatched_quote_count",
        "transcript_chars",
    ):
        if key in event and event[key] is not None:
            val = event[key]
            if key == "error":
                val = str(val)[:500]
            attrs.append(_otel_attr(f"cinerata.{key}", val))

    if status_message:
        attrs.append(_otel_attr("langfuse.observation.status_message", str(status_message)[:500]))

    span: dict[str, Any] = {
        "traceId": trace_id,
        "spanId": span_id,
        "name": name,
        "kind": 1,
        "startTimeUnixNano": str(start_ns),
        "endTimeUnixNano": str(end_ns),
        "attributes": attrs,
        "status": {
            "code": 2 if level == "ERROR" else 1,
            **({"message": str(status_message)[:500]} if status_message else {}),
        },
    }

    return {
        "resourceSpans": [
            {
                "resource": {
                    "attributes": [_otel_attr("service.name", "cinerata-backend")],
                },
                "scopeSpans": [
                    {
                        "scope": {"name": "cinerata.pipeline", "version": "1.0.0"},
                        "spans": [span],
                    }
                ],
            }
        ]
    }


def make_langfuse_trace_callback(
    settings: Settings,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> TraceCallback | None:
    """Return a non-blocking Langfuse OTLP callback when keys exist, or None otherwise.

    Langfuse Cloud retired the v3 `/api/public/ingestion` endpoint on Nov 16, 2026 in favor
    of OTLP/HTTP (`/api/public/otel/v1/traces`). Using thin httpx JSON posts keeps dependencies
    small and guarantees tracing can never slow down or break user-facing drafting requests.
    """
    public_key = settings.langfuse_public_key.strip()
    secret_key = settings.langfuse_secret_key.strip()
    host = settings.langfuse_host.strip().rstrip("/") or "https://us.cloud.langfuse.com"
    capture_content = bool(settings.langfuse_capture_content)

    if not public_key or not secret_key:
        return None

    endpoint = f"{host}/api/public/otel/v1/traces"
    auth = (public_key, secret_key)
    headers = {
        "Content-Type": "application/json",
        "x-langfuse-ingestion-version": "4",
    }
    # Retain strong refs so fire-and-forget tasks are not garbage-collected mid-flight.
    pending_tasks: set[asyncio.Task[None]] = set()

    async def _send(payload: dict[str, Any]) -> None:
        try:
            if http_client is not None and not http_client.is_closed:
                response = await http_client.post(
                    endpoint, auth=auth, headers=headers, json=payload, timeout=5.0
                )
            else:
                async with httpx.AsyncClient() as client:
                    response = await client.post(
                        endpoint, auth=auth, headers=headers, json=payload, timeout=5.0
                    )
            if response.status_code >= 400:
                snippet = response.text[:300].replace("\n", " ")
                logger.warning(
                    "Langfuse OTLP ingestion returned HTTP %s: %s",
                    response.status_code,
                    snippet,
                )
        except Exception:
            logger.warning("Langfuse OTLP ingestion request failed.", exc_info=True)

    def _callback(event: dict[str, Any]) -> None:
        payload = build_langfuse_otlp_payload(event, capture_content=capture_content)
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(_send(payload))
        pending_tasks.add(task)
        task.add_done_callback(pending_tasks.discard)

    return _callback
