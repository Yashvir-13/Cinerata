"""Tests for best-effort Langfuse Cloud tracing callback."""

import asyncio
import json

import httpx

from app.config import Settings
from app.services.observability import (
    build_langfuse_ingestion_batch,
    make_langfuse_trace_callback,
)


def test_returns_none_when_langfuse_keys_missing() -> None:
    settings = Settings(langfuse_public_key="", langfuse_secret_key="")
    assert make_langfuse_trace_callback(settings) is None


def test_builds_ingestion_batch_with_usage_and_metadata() -> None:
    batch = build_langfuse_ingestion_batch(
        {
            "provider": "gemini",
            "model": "gemini-2.5-flash",
            "latency_ms": 420,
            "is_retry": True,
            "quote_count": 3,
            "prompt_tokens": 120,
            "completion_tokens": 80,
            "total_tokens": 200,
        }
    )
    events = batch["batch"]
    assert len(events) == 2
    assert events[0]["type"] == "trace-create"
    gen = events[1]["body"]
    assert gen["model"] == "gemini-2.5-flash"
    assert gen["usage"] == {"input": 120, "output": 80, "total": 200}
    assert gen["metadata"]["is_retry"] is True
    assert gen["metadata"]["quote_count"] == 3


async def test_callback_posts_ingestion_batch_without_blocking() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("Authorization")
        seen["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(207, json={"successes": []})

    settings = Settings(
        langfuse_public_key="pk-lf-test",
        langfuse_secret_key="sk-lf-test",
        langfuse_host="https://cloud.langfuse.com/",
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
        cb = make_langfuse_trace_callback(settings, http_client=http_client)
        assert cb is not None
        cb({"model": "gemini-2.5-flash", "latency_ms": 150, "quote_count": 2})
        await asyncio.sleep(0.05)

    assert seen["url"] == "https://cloud.langfuse.com/api/public/ingestion"
    assert isinstance(seen["auth"], str) and seen["auth"].startswith("Basic ")
    assert isinstance(seen["body"], dict) and "batch" in seen["body"]
