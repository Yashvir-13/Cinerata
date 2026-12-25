"""Gemini REST drafter converting raw transcripts into strict DraftNotePayload JSON."""

import logging
import re
import time
from collections.abc import Callable
from typing import Any, Self

import httpx
from pydantic import ValidationError

from app.config import Settings
from app.domain.enums.department import Department
from app.domain.schemas.note import DraftNotePayload
from app.services.http_retry import request_with_retry

logger = logging.getLogger(__name__)

DRAFTING_UNAVAILABLE_MESSAGE = (
    "Could not draft this note right now. Your transcript is saved as a draft so you can retry."
)

_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
_DEFAULT_MODEL = "gemini-2.5-flash"
_ALLOWED_DEPARTMENTS = ", ".join(item.value for item in Department)
_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)

TraceCallback = Callable[[dict[str, Any]], None]


class DraftingError(RuntimeError):
    """Base error for note drafting failures."""


class DraftingUnavailableError(DraftingError):
    """Raised when Gemini fails, rate-limits, or returns invalid structured JSON."""


class DraftingNotConfiguredError(DraftingUnavailableError):
    """Raised when GEMINI_API_KEY is missing from environment settings."""


def _build_prompt(raw_transcript: str, flagged_quotes: list[str] | None) -> str:
    instructions = (
        "Turn the filmmaker transcript below into one JSON object for a Cinerata Scene Note.\n"
        "Rules:\n"
        "- Use plain, direct filmmaking language. No AI hype, no filler advice, no buzzwords.\n"
        "- Stay strictly grounded in the transcript. Never invent quotes or opinions.\n"
        "- Keep `problem` and `fix` to 1-2 plain factual sentences anchored to the quotes.\n"
        "- Set `failed_attempt` and `lesson` to null unless the speaker explicitly mentions them.\n"
        "- Every quote in `quotes` must be copied verbatim from the transcript.\n"
        "- Include `speaker` and `speaker_role` on each quote when named in the transcript.\n"
        "- Set `verified` to false on every quote (our server checks quotes separately).\n"
        f"- `department` must be one of: {_ALLOWED_DEPARTMENTS}.\n"
        "- Output JSON only with keys: title, department, problem, failed_attempt, fix, "
        "lesson, source_name, tags, quotes (list of {quote, start_ms, end_ms, verified, "
        "speaker, speaker_role}).\n"
    )
    if flagged_quotes:
        flagged_block = "\n".join(f"- {q}" for q in flagged_quotes)
        instructions += (
            "\nThese quotes from your previous draft did NOT match the transcript verbatim:\n"
            f"{flagged_block}\n"
            "Fix them by copying exact words from the transcript, or remove them.\n"
        )
    return f"{instructions}\nTranscript:\n{raw_transcript}"


def _extract_model_text(payload: object) -> str:
    if not isinstance(payload, dict):
        return ""
    candidates = payload.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return ""
    first = candidates[0]
    if not isinstance(first, dict):
        return ""
    content = first.get("content")
    if not isinstance(content, dict):
        return ""
    parts = content.get("parts")
    if not isinstance(parts, list) or not parts:
        return ""
    text = parts[0].get("text") if isinstance(parts[0], dict) else None
    return text if isinstance(text, str) else ""


def _strip_code_fence(raw_text: str) -> str:
    match = _FENCE_RE.match(raw_text)
    return match.group(1) if match else raw_text.strip()


class GeminiNoteDrafter:
    """Calls Gemini REST API directly so drafting stays lightweight and easy to swap."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str = _DEFAULT_MODEL,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
        trace_callback: TraceCallback | None = None,
    ) -> None:
        self._api_key = api_key.strip()
        self._model = model.strip() or _DEFAULT_MODEL
        self._http_client = http_client
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s
        # Optional hook (e.g. Langfuse) kept decoupled so dev/tests need zero tracing setup.
        self._trace_callback = trace_callback

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
        trace_callback: TraceCallback | None = None,
    ) -> Self:
        return cls(
            api_key=settings.gemini_api_key,
            http_client=http_client,
            trace_callback=trace_callback,
        )

    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
    ) -> DraftNotePayload:
        if not self._api_key:
            raise DraftingNotConfiguredError("Gemini API key is not configured.")

        url = f"{_GEMINI_BASE_URL}/{self._model}:generateContent"
        # Pass API key in header instead of URL query string so it never leaks in HTTP logs.
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
        }
        body = {
            "contents": [
                {"role": "user", "parts": [{"text": _build_prompt(raw_transcript, flagged_quotes)}]}
            ],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }

        started = time.monotonic()
        response = await request_with_retry(
            send=lambda client: client.post(url, headers=headers, json=body, timeout=30.0),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=DraftingUnavailableError,
            unavailable_message=DRAFTING_UNAVAILABLE_MESSAGE,
        )
        latency_ms = int((time.monotonic() - started) * 1000)

        try:
            payload = response.json()
        except ValueError as exc:
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Your transcript is saved as a draft."
            ) from exc

        cleaned_text = _strip_code_fence(_extract_model_text(payload))
        if not cleaned_text:
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Your transcript is saved as a draft."
            )

        try:
            draft = DraftNotePayload.model_validate_json(cleaned_text)
        except ValidationError as exc:
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Your transcript is saved as a draft."
            ) from exc

        usage_meta = payload.get("usageMetadata") if isinstance(payload, dict) else None
        if self._trace_callback is not None:
            # Telemetry must be best-effort: never break a successful draft if tracing fails.
            trace_event: dict[str, Any] = {
                "provider": "gemini",
                "model": self._model,
                "latency_ms": latency_ms,
                "is_retry": bool(flagged_quotes),
                "quote_count": len(draft.quotes),
            }
            if isinstance(usage_meta, dict):
                if isinstance(usage_meta.get("promptTokenCount"), int):
                    trace_event["prompt_tokens"] = usage_meta["promptTokenCount"]
                if isinstance(usage_meta.get("candidatesTokenCount"), int):
                    trace_event["completion_tokens"] = usage_meta["candidatesTokenCount"]
                if isinstance(usage_meta.get("totalTokenCount"), int):
                    trace_event["total_tokens"] = usage_meta["totalTokenCount"]
            try:
                self._trace_callback(trace_event)
            except Exception:
                logger.warning("Trace callback failed for Gemini draft.", exc_info=True)

        return draft
