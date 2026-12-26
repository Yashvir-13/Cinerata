"""Shared FastAPI service container with one pooled httpx.AsyncClient."""

from dataclasses import dataclass
from typing import Any, Protocol

import httpx
from fastapi import Request
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph.state import CompiledStateGraph

from app.config import Settings
from app.db.session import get_session_factory
from app.pipeline.graph import build_intake_graph
from app.pipeline.state import IntakeDeps
from app.pipeline.worker import IntakeWorker
from app.services.gemini_drafter import GeminiNoteDrafter
from app.services.observability import make_langfuse_trace_callback
from app.services.providers import (
    DrafterProtocol,
    EmbedderProtocol,
    LookupProtocol,
    RerankerProtocol,
    StorageProtocol,
    TranscriberProtocol,
)
from app.services.search import GeminiEmbedder, OptionalApiReranker
from app.services.storage import SupabaseStorageService
from app.services.tmdb import TmdbLookupClient
from app.services.transcription import CloudTranscriber
from app.services.youtube_captions import fetch_youtube_oembed, make_youtube_caption_fetcher


class JwtVerifierProtocol(Protocol):
    """Verifies a bearer token and returns an AuthUser-like object."""

    def verify_token(self, token: str) -> Any: ...


@dataclass(frozen=True)
class AppServices:
    """Swappable service bundle attached once to app.state during FastAPI lifespan."""

    tmdb_lookup: LookupProtocol
    storage: StorageProtocol
    transcriber: TranscriberProtocol
    drafter: DrafterProtocol
    embedder: EmbedderProtocol
    reranker: RerankerProtocol | None
    checkpointer: BaseCheckpointSaver[Any]
    intake_graph: CompiledStateGraph[Any, Any, Any, Any]
    jwt_verifier: JwtVerifierProtocol
    intake_worker: IntakeWorker | None = None
    http_client: httpx.AsyncClient | None = None
    frontend_url: str = "http://localhost:3000"
    revalidate_secret: str = ""


def build_default_services(
    settings: Settings,
    http_client: httpx.AsyncClient,
    *,
    checkpointer: BaseCheckpointSaver[Any] | None = None,
) -> AppServices:
    """Wire concrete cloud services around a single shared httpx.AsyncClient pool."""
    # Reusing one AsyncClient across TMDB, Storage, STT, Gemini, and reranker avoids
    # repeating TCP/TLS handshakes on every request.
    from app.api.auth import SupabaseJwtVerifier

    tmdb_lookup = TmdbLookupClient(api_key=settings.tmdb_api_key, http_client=http_client)
    storage = SupabaseStorageService.from_settings(settings, http_client=http_client)
    caption_fetcher = make_youtube_caption_fetcher(
        supadata_api_key=settings.supadata_api_key,
        http_client=http_client,
    )
    transcriber = CloudTranscriber.from_settings(
        settings,
        http_client=http_client,
        caption_fetcher=caption_fetcher,
        audio_fetcher=storage.download_object,
    )
    trace_callback = make_langfuse_trace_callback(settings, http_client=http_client)
    drafter = GeminiNoteDrafter.from_settings(
        settings,
        http_client=http_client,
        trace_callback=trace_callback,
    )
    embedder = GeminiEmbedder.from_settings(settings, http_client=http_client)
    reranker = OptionalApiReranker.from_settings(settings, http_client=http_client)
    jwt_verifier = SupabaseJwtVerifier(
        jwt_secret=settings.supabase_jwt_secret,
        supabase_url=settings.supabase_url,
    )
    active_checkpointer: BaseCheckpointSaver[Any] = checkpointer or MemorySaver()
    worker_ref: dict[str, IntakeWorker] = {}

    async def _stage_callback(note_id: str, stage: str) -> None:
        worker = worker_ref.get("worker")
        if worker is not None:
            await worker.update_stage(note_id, stage)

    intake_graph = build_intake_graph(
        IntakeDeps(
            transcriber=transcriber,
            drafter=drafter,
            video_drafter=drafter,
            metadata_fetcher=lambda url: fetch_youtube_oembed(url, http_client=http_client),
            trace_callback=trace_callback,
            stage_callback=_stage_callback,
        ),
        checkpointer=active_checkpointer,
    )
    intake_worker = IntakeWorker(
        intake_graph=intake_graph,
        session_factory=get_session_factory(),
    )
    worker_ref["worker"] = intake_worker
    return AppServices(
        tmdb_lookup=tmdb_lookup,
        storage=storage,
        transcriber=transcriber,
        drafter=drafter,
        embedder=embedder,
        reranker=reranker,
        checkpointer=active_checkpointer,
        intake_graph=intake_graph,
        jwt_verifier=jwt_verifier,
        intake_worker=intake_worker,
        http_client=http_client,
        frontend_url=settings.frontend_url,
        revalidate_secret=settings.revalidate_secret,
    )


def get_services(request: Request) -> AppServices:
    """FastAPI dependency returning the app's configured AppServices."""
    services: AppServices = request.app.state.services
    return services
