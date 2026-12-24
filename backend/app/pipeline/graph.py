"""4-step LangGraph intake workflow: ingest -> draft -> verify_quotes -> human_review."""

from typing import Any, Literal

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.state import CompiledStateGraph
from langgraph.types import interrupt

from app.domain.enums.note_status import NoteStatus
from app.domain.schemas.note import DraftNotePayload
from app.pipeline.state import IntakeDeps, IntakeState
from app.services.gemini_drafter import DraftingError
from app.services.quote_verifier import verify_quotes
from app.services.transcription import TranscriptionError

_MAX_DRAFT_RETRIES = 1


def build_intake_graph(
    deps: IntakeDeps,
    checkpointer: BaseCheckpointSaver[Any],
) -> CompiledStateGraph[Any, Any, Any, Any]:
    """Build the 4-node Scene Note intake workflow with human approval pause."""

    async def ingest_source(state: IntakeState) -> dict[str, Any]:
        # Skip re-fetching/re-transcribing when raw_transcript is already saved on state.
        existing = (state.get("raw_transcript") or "").strip()
        if existing:
            return {"raw_transcript": existing, "error_message": None}

        try:
            transcript = await deps.transcriber.transcribe(
                source_type=state["source_type"],
                source_url=state.get("source_url"),
                source_text=state.get("source_text"),
                audio_storage_key=state.get("audio_storage_key"),
            )
        except TranscriptionError as exc:
            # AP graceful degradation: keep pasted text (if any) safely as a draft.
            return {
                "raw_transcript": state.get("source_text") or "",
                "status": NoteStatus.DRAFT,
                "error_message": str(exc),
            }

        return {
            "raw_transcript": transcript,
            "error_message": None,
            "retry_count": state.get("retry_count", 0),
        }

    async def draft_note(state: IntakeState) -> dict[str, Any]:
        flagged = state.get("mismatched_quotes") or None
        retries = state.get("retry_count", 0)
        next_retries = retries + 1 if flagged else retries

        try:
            draft = await deps.drafter.draft(
                raw_transcript=state.get("raw_transcript", ""),
                flagged_quotes=flagged,
            )
        except DraftingError as exc:
            # Keep raw_transcript on state so the user can retry drafting without re-uploading.
            return {
                "status": NoteStatus.DRAFT,
                "error_message": str(exc),
                "retry_count": next_retries,
            }

        return {
            "draft": draft,
            "error_message": None,
            "retry_count": next_retries,
        }

    async def verify_quotes_node(state: IntakeState) -> dict[str, Any]:
        draft = state.get("draft")
        if draft is None:
            return {"status": NoteStatus.DRAFT, "mismatched_quotes": []}

        checked_quotes, mismatched = verify_quotes(draft.quotes, state.get("raw_transcript", ""))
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
        mismatched = state.get("mismatched_quotes") or []
        retries = state.get("retry_count", 0)
        # Allow at most one automatic re-draft when quotes fail verification; after that,
        # keep verified=False quotes visible so a human resolves them during review.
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
