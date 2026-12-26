"""Tests for best-effort Langfuse Cloud v4 OTLP tracing callback."""

import asyncio
import json

import httpx

from app.config import Settings
from app.services.observability import (
    build_langfuse_otlp_payload,
    make_langfuse_trace_callback,
)


def test_returns_none_when_langfuse_keys_missing() -> None:
    settings = Settings(langfuse_public_key="", langfuse_secret_key="")
    assert make_langfuse_trace_callback(settings) is None


def test_builds_otlp_generation_span_with_usage_and_metadata() -> None:
    payload = build_langfuse_otlp_payload(
        {
            "trace_id": "059f11ff-a3f5-42a9-bbdb-04cda38af8b5",
            "root_name": "scene_note_intake",
            "name": "gemini_draft",
            "provider": "gemini",
            "model": "gemini-3.5-flash-lite",
            "response_model": "gemini-3.5-flash-lite",
            "latency_ms": 420,
            "is_retry": True,
            "quote_count": 3,
            "prompt_tokens": 120,
            "completion_tokens": 80,
            "total_tokens": 200,
            "input": {"transcript": "Email user@example.com with sk-lf-1234567890"},
            "output": {"title": "One lamp night interior"},
        }
    )
    span = payload["resourceSpans"][0]["scopeSpans"][0]["spans"][0]
    assert span["traceId"] == "059f11ffa3f542a9bbdb04cda38af8b5"
    assert len(span["spanId"]) == 16
    attrs = {a["key"]: a["value"] for a in span["attributes"]}
    assert attrs["langfuse.observation.type"]["stringValue"] == "generation"
    assert attrs["gen_ai.request.model"]["stringValue"] == "gemini-3.5-flash-lite"
    assert attrs["langfuse.observation.model.name"]["stringValue"] == "gemini-3.5-flash-lite"
    assert attrs["gen_ai.usage.input_tokens"]["intValue"] == "120"
    assert attrs["gen_ai.usage.output_tokens"]["intValue"] == "80"
    assert attrs["cinerata.is_retry"]["boolValue"] is True
    assert attrs["cinerata.quote_count"]["intValue"] == "3"
    parsed_in = json.loads(attrs["langfuse.observation.input"]["stringValue"])
    assert "user@example.com" not in parsed_in["transcript"]
    assert "sk-lf-1234567890" not in parsed_in["transcript"]
    assert "[REDACTED_EMAIL]" in parsed_in["transcript"]
    assert "[REDACTED_TOKEN]" in parsed_in["transcript"]
    parsed_out = json.loads(attrs["langfuse.observation.output"]["stringValue"])
    assert parsed_out["title"] == "One lamp night interior"


def test_capture_content_false_omits_input_and_output_attributes() -> None:
    payload = build_langfuse_otlp_payload(
        {
            "name": "gemini_draft",
            "input": {"transcript": "secret text"},
            "output": {"title": "secret draft"},
        },
        capture_content=False,
    )
    span = payload["resourceSpans"][0]["scopeSpans"][0]["spans"][0]
    keys = {a["key"] for a in span["attributes"]}
    assert "langfuse.observation.input" not in keys
    assert "langfuse.observation.output" not in keys


def test_builds_otlp_step_span_with_shared_trace_id_and_warning_level() -> None:
    payload = build_langfuse_otlp_payload(
        {
            "trace_id": "note-123",
            "root_name": "scene_note_intake",
            "name": "ingest_source",
            "event_type": "span",
            "provider": "youtube_captions",
            "mode": "video_url_fallback",
            "latency_ms": 210,
            "level": "WARNING",
            "status_message": "YouTube blocked automatic caption access.",
        }
    )
    span = payload["resourceSpans"][0]["scopeSpans"][0]["spans"][0]
    assert len(span["traceId"]) == 32
    assert span["name"] == "ingest_source"
    attrs = {a["key"]: a["value"] for a in span["attributes"]}
    assert attrs["langfuse.observation.type"]["stringValue"] == "span"
    assert attrs["langfuse.observation.level"]["stringValue"] == "WARNING"
    assert "blocked" in attrs["langfuse.observation.status_message"]["stringValue"]


async def test_callback_posts_otlp_payload_without_blocking() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("Authorization")
        seen["version"] = request.headers.get("x-langfuse-ingestion-version")
        seen["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json={})

    settings = Settings(
        langfuse_public_key="pk-lf-test",
        langfuse_secret_key="sk-lf-test",
        langfuse_host="https://us.cloud.langfuse.com/",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
        cb = make_langfuse_trace_callback(settings, http_client=http_client)
        assert cb is not None
        cb({"model": "gemini-3.5-flash-lite", "latency_ms": 150, "quote_count": 2})
        await asyncio.sleep(0.05)

    assert seen["url"] == "https://us.cloud.langfuse.com/api/public/otel/v1/traces"
    assert isinstance(seen["auth"], str) and seen["auth"].startswith("Basic ")
    assert seen["version"] == "4"
    assert isinstance(seen["body"], dict) and "resourceSpans" in seen["body"]
