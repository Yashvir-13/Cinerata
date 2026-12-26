"""State schema and injected dependencies for the 4-step intake workflow."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, TypedDict

from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.note import DraftNotePayload
from app.services.providers import (
    DrafterProtocol,
    TranscriberProtocol,
    VideoUrlDrafterProtocol,
)

MetadataFetcher = Callable[[str], Awaitable[dict[str, str] | None]]
TraceCallback = Callable[[dict[str, Any]], None]
StageCallback = Callable[[str, str], Awaitable[None]]


class IntakeState(TypedDict, total=False):
    """Serializable workflow state stored inside LangGraph checkpoints."""

    source_type: SourceType
    source_url: str | None
    source_name: str | None
    source_text: str | None
    audio_storage_key: str | None
    trace_id: str | None

    raw_transcript: str
    draft_mode: str | None
    caption_fallback_reason: str | None
    draft: DraftNotePayload | None
    mismatched_quotes: list[str]
    retry_count: int
    status: NoteStatus
    error_message: str | None
    approved_payload: DraftNotePayload | None


@dataclass(frozen=True)
class IntakeDeps:
    """Swappable external services injected into the intake graph."""

    transcriber: TranscriberProtocol
    drafter: DrafterProtocol
    video_drafter: VideoUrlDrafterProtocol | None = None
    metadata_fetcher: MetadataFetcher | None = None
    trace_callback: TraceCallback | None = None
    stage_callback: StageCallback | None = None
