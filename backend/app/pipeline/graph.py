"""4-step LangGraph intake workflow: ingest -> draft -> verify_quotes -> human_review."""

import logging
import time
from typing import Any, Literal

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import interrupt

from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.note import DraftNotePayload
from app.pipeline.state import IntakeDeps, IntakeState
from app.services.gemini_drafter import DraftingError
from app.services.quote_verifier import verify_quotes
from app.services.transcription import TranscriptionError
from app.services.youtube_captions import (
    YouTubeCaptionsBlockedError,
    extract_youtube_video_id,
)

logger = logging.getLogger(__name__)
_MAX_DRAFT_RETRIES = 1


def _emit_step_trace(deps: IntakeDeps, event: dict[str, Any]) -> None:
    if deps.trace_callback is None:
        return
    try:
        deps.trace_callback(event)
    except Exception:
        logger.warning("Trace callback failed for pipeline step.", exc_info=True)


async def _notify_stage(deps: IntakeDeps, trace_id: str | None, stage: str) -> None:
    if not trace_id or deps.stage_callback is None:
        return
    try:
        await deps.stage_callback(trace_id, stage)
    except Exception:
        logger.warning("Stage progress update failed for %s -> %s.", trace_id, stage)


def build_intake_graph(
    deps: IntakeDeps,
    checkpointer: BaseCheckpointSaver[Any],
) -> CompiledStateGraph[Any, Any, Any, Any]:
    """Build the 4-node Scene Note intake workflow with human approval pause."""

    async def ingest_source(state: IntakeState) -> dict[str, Any]:
        trace_id = state.get("trace_id")
        source_type = state["source_type"]
        source_url = state.get("source_url")
        source_name = state.get("source_name")
        started = time.monotonic()
        await _notify_stage(deps, trace_id, "ingesting")

        trace_in: dict[str, Any] = {
            "source_type": source_type.value,
            "source_url": source_url,
            "has_source_text": bool((state.get("source_text") or "").strip()),
        }

        # Best-effort YouTube oEmbed lookup so channel name fills `source_name` automatically.
        if (
            source_type == SourceType.URL
            and source_url
            and not source_name
            and deps.metadata_fetcher is not None
        ):
            try:
                meta = await deps.metadata_fetcher(source_url)
                if meta and meta.get("author_name"):
                    source_name = meta["author_name"]
            except Exception:
                logger.warning("YouTube oEmbed metadata fetch failed.", exc_info=True)

        # Skip re-fetching/re-transcribing when raw_transcript is already saved on state.
        existing = (state.get("raw_transcript") or "").strip()
        if existing:
            return {
                "raw_transcript": existing,
                "source_name": source_name,
                "draft_mode": "transcript",
                "caption_fallback_reason": None,
                "error_message": None,
            }

        try:
            transcript = await deps.transcriber.transcribe(
                source_type=source_type,
                source_url=source_url,
                source_text=state.get("source_text"),
                audio_storage_key=state.get("audio_storage_key"),
            )
        except YouTubeCaptionsBlockedError as exc:
            latency_ms = int((time.monotonic() - started) * 1000)
            fallback_reason = getattr(exc, "reason", str(exc))
            # Option C fallback: when YouTube blocks/lacks captions, create a summary-only draft.
            if (
                source_type == SourceType.URL
                and source_url
                and extract_youtube_video_id(source_url)
                and deps.video_drafter is not None
            ):
                _emit_step_trace(
                    deps,
                    {
                        "trace_id": trace_id,
                        "root_name": "scene_note_intake",
                        "name": "ingest_source",
                        "event_type": "span",
                        "provider": "youtube_captions",
                        "source_type": source_type.value,
                        "mode": "video_url_fallback",
                        "latency_ms": latency_ms,
                        "input": trace_in,
                        "output": {
                            "fallback": "video_url",
                            "reason": fallback_reason,
                            "source_name": source_name,
                        },
                        "level": "WARNING",
                        "status_message": fallback_reason,
                    },
                )
                return {
                    "raw_transcript": "",
                    "source_name": source_name,
                    "draft_mode": "video_url",
                    "caption_fallback_reason": fallback_reason,
                    "error_message": None,
                }

            _emit_step_trace(
                deps,
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "ingest_source",
                    "event_type": "span",
                    "provider": "youtube_captions",
                    "source_type": source_type.value,
                    "latency_ms": latency_ms,
                    "input": trace_in,
                    "output": {"error": str(exc)},
                    "level": "ERROR",
                    "error": str(exc),
                },
            )
            return {
                "raw_transcript": state.get("source_text") or "",
                "source_name": source_name,
                "status": NoteStatus.DRAFT,
                "error_message": str(exc),
            }
        except TranscriptionError as exc:
            latency_ms = int((time.monotonic() - started) * 1000)
            _emit_step_trace(
                deps,
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "ingest_source",
                    "event_type": "span",
                    "provider": "transcriber",
                    "source_type": source_type.value,
                    "latency_ms": latency_ms,
                    "input": trace_in,
                    "output": {"error": str(exc)},
                    "level": "ERROR",
                    "error": str(exc),
                },
            )
            # AP graceful degradation: keep pasted text (if any) safely as a draft.
            return {
                "raw_transcript": state.get("source_text") or "",
                "source_name": source_name,
                "status": NoteStatus.DRAFT,
                "error_message": str(exc),
            }

        latency_ms = int((time.monotonic() - started) * 1000)
        _emit_step_trace(
            deps,
            {
                "trace_id": trace_id,
                "root_name": "scene_note_intake",
                "name": "ingest_source",
                "event_type": "span",
                "provider": "transcriber",
                "source_type": source_type.value,
                "mode": "transcript",
                "latency_ms": latency_ms,
                "transcript_chars": len(transcript),
                "input": trace_in,
                "output": {
                    "source_name": source_name,
                    "transcript_chars": len(transcript),
                    "transcript_preview": transcript,
                },
                "level": "DEFAULT",
            },
        )
        return {
            "raw_transcript": transcript,
            "source_name": source_name,
            "draft_mode": "transcript",
            "caption_fallback_reason": None,
            "error_message": None,
            "retry_count": state.get("retry_count", 0),
        }

    async def draft_note(state: IntakeState) -> dict[str, Any]:
        trace_id = state.get("trace_id")
        draft_mode = state.get("draft_mode") or "transcript"
        source_url = state.get("source_url")
        raw_transcript = state.get("raw_transcript", "")
        flagged = state.get("mismatched_quotes") or None
        retries = state.get("retry_count", 0)
        next_retries = retries + 1 if flagged else retries
        await _notify_stage(deps, trace_id, "drafting")

        try:
            if (
                draft_mode == "video_url"
                and not raw_transcript.strip()
                and source_url
                and deps.video_drafter is not None
            ):
                draft = await deps.video_drafter.draft_from_video_url(
                    source_url=source_url,
                    trace_id=trace_id,
                )
            else:
                try:
                    draft = await deps.drafter.draft(
                        raw_transcript=raw_transcript,
                        flagged_quotes=flagged,
                        trace_id=trace_id,  # type: ignore[call-arg]
                    )
                except TypeError:
                    draft = await deps.drafter.draft(
                        raw_transcript=raw_transcript,
                        flagged_quotes=flagged,
                    )
        except DraftingError as exc:
            # Keep raw_transcript on state so the user can retry drafting without re-uploading.
            return {
                "status": NoteStatus.DRAFT,
                "error_message": str(exc),
                "retry_count": next_retries,
            }

        source_name = state.get("source_name") or draft.source_name
        if source_name and not draft.source_name:
            draft = draft.model_copy(update={"source_name": source_name})

        return {
            "draft": draft,
            "source_name": source_name,
            "error_message": None,
            "retry_count": next_retries,
        }

    async def verify_quotes_node(state: IntakeState) -> dict[str, Any]:
        trace_id = state.get("trace_id")
        draft = state.get("draft")
        await _notify_stage(deps, trace_id, "verifying")
        if draft is None:
            return {"status": NoteStatus.DRAFT, "mismatched_quotes": []}

        # Video URL fallback is summary-only: strip quotes honestly instead of faking checks.
        if state.get("draft_mode") == "video_url" and not (
            state.get("raw_transcript") or ""
        ).strip():
            updated_draft = draft.model_copy(update={"quotes": []})
            _emit_step_trace(
                deps,
                {
                    "trace_id": trace_id,
                    "root_name": "scene_note_intake",
                    "name": "verify_quotes",
                    "event_type": "span",
                    "provider": "quote_verifier",
                    "mode": "video_url",
                    "quote_count": 0,
                    "verified_quote_count": 0,
                    "mismatched_quote_count": 0,
                    "input": {"mode": "video_url", "incoming_quotes": len(draft.quotes)},
                    "output": {"kept_quotes": 0, "reason": "summary_only_no_captions"},
                    "level": "WARNING",
                    "status_message": "Summary-only video draft; add quotes from the player.",
                },
            )
            return {
                "draft": updated_draft,
                "mismatched_quotes": [],
                "status": NoteStatus.IN_REVIEW,
            }

        checked_quotes, mismatched = verify_quotes(draft.quotes, state.get("raw_transcript", ""))
        verified_count = sum(1 for q in checked_quotes if q.verified)
        _emit_step_trace(
            deps,
            {
                "trace_id": trace_id,
                "root_name": "scene_note_intake",
                "name": "verify_quotes",
                "event_type": "span",
                "provider": "quote_verifier",
                "mode": "transcript",
                "quote_count": len(checked_quotes),
                "verified_quote_count": verified_count,
                "mismatched_quote_count": len(mismatched),
                "input": {
                    "mode": "transcript",
                    "quotes": [q.quote for q in draft.quotes],
                },
                "output": {
                    "verified_count": verified_count,
                    "mismatched_quotes": mismatched,
                },
                "level": "WARNING" if mismatched else "DEFAULT",
            },
        )
        updated_draft = draft.model_copy(update={"quotes": checked_quotes})
        return {
            "draft": updated_draft,
            "mismatched_quotes": mismatched,
            "status": NoteStatus.IN_REVIEW,
        }

    async def human_review(state: IntakeState) -> dict[str, Any]:
        draft = state.get("draft")
        # Pause execution and persist state in Postgres/MemorySaver until a human approves.
        decision = interrupt(
            {
                "draft": draft.model_dump() if draft is not None else None,
                "mismatched_quotes": state.get("mismatched_quotes", []),
                "raw_transcript": state.get("raw_transcript", ""),
                "draft_mode": state.get("draft_mode"),
            }
        )
        approved = DraftNotePayload.model_validate(decision)
        return {
            "draft": approved,
            "approved_payload": approved,
            "status": NoteStatus.PUBLISHED,
        }

    def route_after_ingest(state: IntakeState) -> Literal["draft_note", "__end__"]:
        return "__end__" if state.get("error_message") else "draft_note"

    def route_after_draft(state: IntakeState) -> Literal["verify_quotes", "__end__"]:
        return "__end__" if state.get("error_message") else "verify_quotes"

    def route_after_verify(state: IntakeState) -> Literal["draft_note", "human_review"]:
        if state.get("draft_mode") == "video_url":
            return "human_review"
        mismatched = state.get("mismatched_quotes") or []
        retries = state.get("retry_count", 0)
        if mismatched and retries < _MAX_DRAFT_RETRIES:
            return "draft_note"
        return "human_review"

    builder = StateGraph(IntakeState)
    builder.add_node("ingest_source", ingest_source)
    builder.add_node("draft_note", draft_note)
    builder.add_node("verify_quotes", verify_quotes_node)
    builder.add_node("human_review", human_review)

    builder.add_edge(START, "ingest_source")
    builder.add_conditional_edges(
        "ingest_source",
        route_after_ingest,
        {"draft_note": "draft_note", "__end__": END},
    )
    builder.add_conditional_edges(
        "draft_note",
        route_after_draft,
        {"verify_quotes": "verify_quotes", "__end__": END},
    )
    builder.add_conditional_edges(
        "verify_quotes",
        route_after_verify,
        {"draft_note": "draft_note", "human_review": "human_review"},
    )
    builder.add_edge("human_review", END)

    return builder.compile(checkpointer=checkpointer)
