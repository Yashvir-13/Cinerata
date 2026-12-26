"""Gemini REST drafter converting transcripts or YouTube videos into DraftNotePayload JSON."""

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
VIDEO_DRAFTING_UNAVAILABLE_MESSAGE = (
    "Could not draft from this video right now. Paste a transcript or upload audio instead."
)

_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
_DEFAULT_MODEL = "gemini-3.5-flash-lite"
_ALLOWED_DEPARTMENTS = [item.value for item in Department]
_ALLOWED_DEPARTMENTS_TEXT = ", ".join(_ALLOWED_DEPARTMENTS)
_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)

TraceCallback = Callable[[dict[str, Any]], None]

_SHARED_VOICE_RULES = (
    "You edit Scene Notes for Cinerata, a plain-spoken filmmaking craft archive.\n"
    "Write like a working gaffer, editor, or script supervisor logging one real problem "
    "and how the crew solved it — terse, concrete, zero filler.\n\n"
    "Strict writing rules:\n"
    "- `title`: 4-9 words, sentence case, concrete action. No essay colons ('How X: ...').\n"
    "- `problem`: 1-2 short factual sentences (<=35 words).\n"
    "- `failed_attempt`: null unless explicitly described; otherwise <=35 words.\n"
    "- `fix`: 1-3 short factual sentences naming the real rig/tool/choice (<=55 words).\n"
    "- `lesson`: null unless explicitly stated by the filmmaker; "
    "otherwise 1 sentence (<=25 words).\n"
    "- `tags`: 2-5 lowercase hyphenated craft tags (e.g. 'water-tank', 'negative-fill'). "
    "Never use generic tags: film, movie, filmmaking, bts, interview, video.\n"
    "- Banned words/phrases: ultimately, seamlessly, elevate, unlock, masterclass, underscores, "
    "showcases, testament, delve, pivotal, compelling, nuanced, harness, journey, in order to, "
    "it's worth noting, demonstrates how, grounding visual effects.\n"
    f"- `department` must be one of: {_ALLOWED_DEPARTMENTS_TEXT}.\n\n"
    "Style example:\n"
    "BAD: 'Bright desert sunlight and harsh outdoor environments made traditional blue screens "
    "unviable, demonstrating how practical elements elevate VFX seamlessly.'\n"
    "GOOD: 'Blue and green screens spilled unnatural color onto armor in bright desert sun. "
    "They shot real sand outdoors and swapped in sand-colored screens inverted in post.'"
)

_TRANSCRIPT_SYSTEM_INSTRUCTION = (
    f"{_SHARED_VOICE_RULES}\n\n"
    "Quote rules (transcript mode):\n"
    "- Copy 2-4 verbatim quotes (1-2 complete spoken sentences each) directly from the "
    "transcript. Do not paraphrase or stitch distant lines with ellipses.\n"
    "- Include `speaker` and `speaker_role` only when named in the transcript; else null.\n"
    "- Convert line timestamps like [02:15] to integer milliseconds (135000); use 0 when missing.\n"
    "- Always set `verified` to false (our server verifies quotes deterministically)."
)

_VIDEO_SYSTEM_INSTRUCTION = (
    f"{_SHARED_VOICE_RULES}\n\n"
    "Summary-only video mode (CRITICAL):\n"
    "- Captions could not be fetched, so there is NO verified transcript to quote from.\n"
    "- ALWAYS return `quotes: []` (an empty list). Never guess quotes or timestamps.\n"
    "- Report only concrete problems and fixes clearly stated or shown in the video."
)

_QUOTE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "quote": {"type": "STRING"},
        "start_ms": {"type": "INTEGER"},
        "end_ms": {"type": "INTEGER", "nullable": True},
        "verified": {"type": "BOOLEAN"},
        "speaker": {"type": "STRING", "nullable": True},
        "speaker_role": {"type": "STRING", "nullable": True},
    },
    "required": ["quote", "start_ms", "verified"],
}

_DRAFT_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "title": {"type": "STRING"},
        "department": {"type": "STRING", "enum": _ALLOWED_DEPARTMENTS},
        "problem": {"type": "STRING"},
        "failed_attempt": {"type": "STRING", "nullable": True},
        "fix": {"type": "STRING"},
        "lesson": {"type": "STRING", "nullable": True},
        "source_name": {"type": "STRING", "nullable": True},
        "tags": {"type": "ARRAY", "items": {"type": "STRING"}},
        "quotes": {"type": "ARRAY", "items": _QUOTE_SCHEMA},
    },
    "required": ["title", "department", "problem", "fix", "tags", "quotes"],
}


class DraftingError(RuntimeError):
    """Base error for note drafting failures."""


class DraftingUnavailableError(DraftingError):
    """Raised when Gemini fails, rate-limits, or returns invalid structured JSON."""


class DraftingNotConfiguredError(DraftingUnavailableError):
    """Raised when GEMINI_API_KEY is missing from environment settings."""


def _build_prompt(raw_transcript: str, flagged_quotes: list[str] | None) -> str:
    prompt = "Extract one Cinerata Scene Note JSON object from the transcript below.\n"
    if flagged_quotes:
        flagged_block = "\n".join(f"- {q}" for q in flagged_quotes)
        prompt += (
            "\nThese quotes from your previous draft did NOT match the transcript verbatim:\n"
            f"{flagged_block}\n"
            "Replace them with exact words from the transcript, or remove them.\n"
        )
    return f"{prompt}\nTranscript:\n{raw_transcript}"


def _build_video_user_prompt() -> str:
    return (
        "Summarize the concrete craft problem, any failed approach mentioned, and how the crew "
        "fixed it from this video. Keep `quotes` as an empty list `[]`."
    )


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


def _normalize_tags(tags: list[str]) -> list[str]:
    banned = {"film", "movie", "filmmaking", "bts", "interview", "video"}
    out: list[str] = []
    for raw in tags:
        slug = re.sub(r"[^a-z0-9]+", "-", raw.lower()).strip("-")
        if not slug or slug in banned or slug in out:
            continue
        out.append(slug)
        if len(out) >= 5:
            break
    return out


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
            model=settings.gemini_model,
            http_client=http_client,
            trace_callback=trace_callback,
        )

    def _emit_trace(self, event: dict[str, Any]) -> None:
        if self._trace_callback is None:
            return
        # Telemetry must be best-effort: never break drafting if tracing fails.
        try:
            self._trace_callback(event)
        except Exception:
            logger.warning("Trace callback failed for Gemini draft.", exc_info=True)

    async def _generate_draft(
        self,
        *,
        body: dict[str, Any],
        mode: str,
        is_retry: bool,
        timeout_s: float,
        max_retries: int,
        unavailable_message: str,
        trace_input: dict[str, Any],
        trace_id: str | None = None,
    ) -> DraftNotePayload:
        if not self._api_key:
            raise DraftingNotConfiguredError("Gemini API key is not configured.")

        url = f"{_GEMINI_BASE_URL}/{self._model}:generateContent"
        # Pass API key in header instead of URL query string so it never leaks in HTTP logs.
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
        }

        started = time.monotonic()
        try:
            response = await request_with_retry(
                send=lambda client: client.post(url, headers=headers, json=body, timeout=timeout_s),
                http_client=self._http_client,
                max_retries=max_retries,
                retry_delay_s=self._retry_delay_s,
                error_factory=DraftingUnavailableError,
                unavailable_message=unavailable_message,
            )
        except DraftingUnavailableError as exc:
            latency_ms = int((time.monotonic() - started) * 1000)
            self._emit_trace(
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "gemini_draft",
                    "provider": "gemini",
                    "model": self._model,
                    "mode": mode,
                    "latency_ms": latency_ms,
                    "is_retry": is_retry,
                    "quote_count": 0,
                    "input": trace_input,
                    "output": {"error": str(exc)},
                    "level": "ERROR",
                    "error": str(exc),
                }
            )
            raise

        latency_ms = int((time.monotonic() - started) * 1000)

        try:
            payload = response.json()
        except ValueError as exc:
            self._emit_trace(
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "gemini_draft",
                    "provider": "gemini",
                    "model": self._model,
                    "mode": mode,
                    "latency_ms": latency_ms,
                    "is_retry": is_retry,
                    "quote_count": 0,
                    "input": trace_input,
                    "output": {"raw_error": "invalid_http_json"},
                    "level": "ERROR",
                    "error": "Gemini returned invalid JSON envelope.",
                }
            )
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Please retry or edit manually."
            ) from exc

        raw_model_text = _extract_model_text(payload)
        cleaned_text = _strip_code_fence(raw_model_text)
        response_model = (
            str(payload.get("modelVersion") or self._model)
            if isinstance(payload, dict)
            else self._model
        )

        if not cleaned_text:
            self._emit_trace(
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "gemini_draft",
                    "provider": "gemini",
                    "model": self._model,
                    "response_model": response_model,
                    "mode": mode,
                    "latency_ms": latency_ms,
                    "is_retry": is_retry,
                    "quote_count": 0,
                    "input": trace_input,
                    "output": {"raw_model_text": ""},
                    "level": "ERROR",
                    "error": "Gemini returned an empty response.",
                }
            )
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Please retry or edit manually."
            )

        try:
            draft = DraftNotePayload.model_validate_json(cleaned_text)
        except ValidationError as exc:
            self._emit_trace(
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "gemini_draft",
                    "provider": "gemini",
                    "model": self._model,
                    "response_model": response_model,
                    "mode": mode,
                    "latency_ms": latency_ms,
                    "is_retry": is_retry,
                    "quote_count": 0,
                    "input": trace_input,
                    "output": {"raw_model_text": cleaned_text[:4_000]},
                    "level": "ERROR",
                    "error": "Gemini draft failed schema validation.",
                }
            )
            raise DraftingUnavailableError(
                "Gemini did not return a valid draft. Please retry or edit manually."
            ) from exc

        draft = draft.model_copy(update={"tags": _normalize_tags(draft.tags)})

        usage_meta = payload.get("usageMetadata") if isinstance(payload, dict) else None
        trace_event: dict[str, Any] = {
            "trace_id": trace_id,
            "root_name": "scene_note_intake",
            "name": "gemini_draft",
            "provider": "gemini",
            "model": self._model,
            "response_model": response_model,
            "mode": mode,
            "latency_ms": latency_ms,
            "is_retry": is_retry,
            "quote_count": len(draft.quotes),
            "input": trace_input,
            "output": draft.model_dump(),
        }
        if isinstance(usage_meta, dict):
            if isinstance(usage_meta.get("promptTokenCount"), int):
                trace_event["prompt_tokens"] = usage_meta["promptTokenCount"]
            if isinstance(usage_meta.get("candidatesTokenCount"), int):
                trace_event["completion_tokens"] = usage_meta["candidatesTokenCount"]
            if isinstance(usage_meta.get("totalTokenCount"), int):
                trace_event["total_tokens"] = usage_meta["totalTokenCount"]
        self._emit_trace(trace_event)
        return draft

    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
        trace_id: str | None = None,
    ) -> DraftNotePayload:
        body: dict[str, Any] = {
            "systemInstruction": {
                "parts": [{"text": _TRANSCRIPT_SYSTEM_INSTRUCTION}],
            },
            "contents": [
                {"role": "user", "parts": [{"text": _build_prompt(raw_transcript, flagged_quotes)}]}
            ],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
                "responseSchema": _DRAFT_RESPONSE_SCHEMA,
            },
        }
        return await self._generate_draft(
            body=body,
            mode="transcript",
            is_retry=bool(flagged_quotes),
            timeout_s=30.0,
            max_retries=self._max_retries,
            unavailable_message=DRAFTING_UNAVAILABLE_MESSAGE,
            trace_input={
                "mode": "transcript",
                "transcript_chars": len(raw_transcript),
                "transcript": raw_transcript,
                "flagged_quotes": flagged_quotes or [],
            },
            trace_id=trace_id,
        )

    async def draft_from_video_url(
        self,
        *,
        source_url: str,
        trace_id: str | None = None,
    ) -> DraftNotePayload:
        """Draft a summary-only Scene Note from a YouTube URL when captions are blocked.

        Always strips quotes so the model can never publish drifted quotes or fake timestamps;
        human reviewers add verified quotes from the embedded player instead.
        """
        clean_url = source_url.strip()
        body: dict[str, Any] = {
            "systemInstruction": {
                "parts": [{"text": _VIDEO_SYSTEM_INSTRUCTION}],
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"fileData": {"fileUri": clean_url}},
                        {"text": _build_video_user_prompt()},
                    ],
                }
            ],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
                "responseSchema": _DRAFT_RESPONSE_SCHEMA,
            },
        }
        draft = await self._generate_draft(
            body=body,
            mode="video_url",
            is_retry=False,
            timeout_s=90.0,
            # Zero retries avoids multiplying ~36k video token spend on doomed requests.
            max_retries=0,
            unavailable_message=VIDEO_DRAFTING_UNAVAILABLE_MESSAGE,
            trace_input={
                "mode": "video_url",
                "source_url": clean_url,
                "prompt": _build_video_user_prompt(),
            },
            trace_id=trace_id,
        )
        return draft.model_copy(update={"quotes": []})
