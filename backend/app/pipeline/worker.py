"""Bounded Postgres-backed asyncio worker pool for async Scene Note intake."""

import asyncio
import logging
from datetime import timedelta
from typing import Any

from langgraph.graph.state import CompiledStateGraph
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import SceneNote
from app.db.models.base import utc_now
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.note import DraftNotePayload

logger = logging.getLogger(__name__)

_DEFAULT_CONCURRENCY = 2
_STALE_LEASE_MINUTES = 5


class IntakeWorker:
    """Runs queued intake jobs in bounded background tasks with safe short DB sessions.

    Never holds an AsyncSession open across slow external HTTP calls (YouTube/STT/Gemini),
    and sweeps orphaned `queued` / stale `running` rows on startup so restarts recover cleanly.
    """

    def __init__(
        self,
        *,
        intake_graph: CompiledStateGraph[Any, Any, Any, Any],
        session_factory: async_sessionmaker[AsyncSession],
        concurrency: int = _DEFAULT_CONCURRENCY,
        stale_lease_minutes: int = _STALE_LEASE_MINUTES,
    ) -> None:
        self._graph = intake_graph
        self._session_factory = session_factory
        self._concurrency = max(1, concurrency)
        self._stale_lease = timedelta(minutes=max(1, stale_lease_minutes))
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._in_flight: set[str] = set()
        self._tasks: list[asyncio.Task[None]] = []
        self._started = False

    async def start(self) -> None:
        """Start worker tasks and re-queue any orphaned intake jobs from prior runs."""
        if self._started:
            return
        self._started = True
        for idx in range(self._concurrency):
            task = asyncio.create_task(self._worker_loop(), name=f"intake-worker-{idx}")
            self._tasks.append(task)
        try:
            recovered = await self.recover_orphaned_jobs()
            if recovered:
                logger.info("Recovered %s orphaned intake job(s) on startup.", recovered)
        except Exception:
            logger.warning("Orphaned intake recovery sweep failed on startup.", exc_info=True)

    async def stop(self) -> None:
        """Cancel running worker tasks cleanly on FastAPI shutdown."""
        if not self._started:
            return
        self._started = False
        for task in self._tasks:
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()

    def enqueue(self, note_id: str) -> None:
        """Enqueue a committed Scene Note ID without blocking the HTTP request."""
        if not note_id or note_id in self._in_flight:
            return
        self._in_flight.add(note_id)
        self._queue.put_nowait(note_id)

    async def update_stage(self, note_id: str, stage: str) -> None:
        """Persist live workflow stage progress in a short independent transaction."""
        allowed = {"queued", "ingesting", "drafting", "verifying", "done", "failed"}
        if stage not in allowed:
            return
        async with self._session_factory() as session:
            note = await session.get(SceneNote, note_id)
            if note is None or note.intake_status not in {"queued", "running"}:
                return
            note.intake_stage = stage
            note.intake_updated_at = utc_now()
            await session.commit()

    async def recover_orphaned_jobs(self) -> int:
        """Find queued rows or stale running rows left behind after a crash/restart."""
        cutoff = utc_now() - self._stale_lease
        async with self._session_factory() as session:
            rows = (
                await session.execute(
                    select(SceneNote.id).where(
                        or_(
                            SceneNote.intake_status == "queued",
                            (
                                (SceneNote.intake_status == "running")
                                & (
                                    SceneNote.intake_updated_at.is_(None)
                                    | (SceneNote.intake_updated_at < cutoff)
                                )
                            ),
                        )
                    )
                )
            ).scalars().all()
        for note_id in rows:
            self.enqueue(note_id)
        return len(rows)

    async def _worker_loop(self) -> None:
        while True:
            note_id = await self._queue.get()
            try:
                await self.process_note(note_id)
            except asyncio.CancelledError:
                # Re-raise on shutdown so the row remains recoverable on next startup.
                raise
            except Exception:
                logger.exception("Intake worker failed unexpectedly for note %s.", note_id)
                await self._mark_failed(
                    note_id,
                    "Drafting stopped unexpectedly. Please retry or edit manually.",
                )
            finally:
                self._in_flight.discard(note_id)
                self._queue.task_done()

    async def _mark_failed(self, note_id: str, error_message: str) -> None:
        try:
            async with self._session_factory() as session:
                note = await session.get(SceneNote, note_id)
                if note is None:
                    return
                now = utc_now()
                note.intake_status = "failed"
                note.intake_stage = "failed"
                note.intake_error = error_message[:500]
                note.intake_finished_at = now
                note.intake_updated_at = now
                await session.commit()
        except Exception:
            logger.exception("Could not persist failed intake state for note %s.", note_id)

    async def process_note(self, note_id: str) -> None:
        """Execute one intake job across three short DB phases (never hold session in I/O)."""
        # Phase A: claim job and snapshot inputs, then close session immediately.
        initial_state: dict[str, Any]
        async with self._session_factory() as session:
            note = await session.get(SceneNote, note_id)
            if note is None:
                return
            if note.status == NoteStatus.PUBLISHED.value:
                return
            if note.intake_status not in {"queued", "running"}:
                return

            now = utc_now()
            note.intake_status = "running"
            note.intake_stage = "ingesting"
            note.intake_error = None
            note.intake_attempts = int(note.intake_attempts or 0) + 1
            note.intake_started_at = now
            note.intake_updated_at = now
            note.intake_finished_at = None

            initial_state = {
                "source_type": SourceType(note.source_type),
                "source_url": note.source_url,
                "source_name": note.source_name,
                "source_text": note.raw_transcript or None,
                "raw_transcript": note.raw_transcript or "",
                "trace_id": note.id,
                "error_message": None,
                "retry_count": 0,
            }
            # Audio storage keys aren't stored separately on SceneNote; pull from checkpoint if any.
            await session.commit()

        # Retrieve audio_storage_key from initial checkpoint when processing voice notes.
        if initial_state["source_type"] == SourceType.AUDIO:
            try:
                snap = await self._graph.aget_state({"configurable": {"thread_id": note_id}})
                vals = snap.values if isinstance(snap.values, dict) else {}
                if vals.get("audio_storage_key"):
                    initial_state["audio_storage_key"] = vals["audio_storage_key"]
            except Exception:
                logger.warning("Could not load audio_storage_key checkpoint for %s.", note_id)

        # Phase B: run LangGraph workflow with zero DB connection held open.
        result = await self._graph.ainvoke(
            initial_state,
            config={"configurable": {"thread_id": note_id}},
        )

        # Phase C: open a fresh session, handle concurrent deletes cleanly, persist output.
        async with self._session_factory() as session:
            note = await session.get(SceneNote, note_id)
            if note is None:
                return

            now = utc_now()
            draft: DraftNotePayload | None = result.get("draft")
            error_message = result.get("error_message")
            raw_transcript = str(result.get("raw_transcript") or note.raw_transcript)
            note.raw_transcript = raw_transcript
            if not note.source_name and result.get("source_name"):
                note.source_name = str(result["source_name"]).strip() or None
            if result.get("draft_mode"):
                note.draft_mode = str(result["draft_mode"])
            note.caption_fallback_reason = (
                str(result["caption_fallback_reason"])
                if result.get("caption_fallback_reason")
                else None
            )

            if draft is not None:
                note.title = draft.title
                note.department = draft.department.value
                note.problem = draft.problem
                note.failed_attempt = draft.failed_attempt
                note.fix = draft.fix
                note.lesson = draft.lesson
                note.tags = [t.strip().lower() for t in draft.tags if t.strip()]
                note.quotes_json = [q.model_dump() for q in draft.quotes]
                if not note.source_name and draft.source_name:
                    note.source_name = draft.source_name.strip()

            final_status: NoteStatus = result.get("status", NoteStatus.DRAFT)
            note.status = final_status.value
            note.intake_finished_at = now
            note.intake_updated_at = now
            if error_message:
                note.intake_status = "failed"
                note.intake_stage = "failed"
                note.intake_error = str(error_message)[:500]
            else:
                note.intake_status = "ready"
                note.intake_stage = "done"
                note.intake_error = None
            await session.commit()
