"""Shared FastAPI service container with one pooled httpx.AsyncClient."""

from dataclasses import dataclass
from typing import Any, Protocol

import httpx
from fastapi import Request
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph.state import CompiledStateGraph

from app.config import Settings
from app.pipeline.graph import build_intake_graph
from app.pipeline.state import IntakeDeps
from app.services.gemini_drafter import GeminiNoteDrafter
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


def build_default_services(settings: Settings, http_client: httpx.AsyncClient) -> AppServices:
    """Wire concrete cloud services around a single shared httpx.AsyncClient pool."""
    # Reusing one AsyncClient across TMDB, Storage, STT, Gemini, and reranker avoids
    # repeating TCP/TLS handshakes on every request.
    from app.api.auth import SupabaseJwtVerifier

    tmdb_lookup = TmdbLookupClient(api_key=settings.tmdb_api_key, http_client=http_client)
    storage = SupabaseStorageService.from_settings(settings, http_client=http_client)
    transcriber = CloudTranscriber.from_settings(settings, http_client=http_client)
    drafter = GeminiNoteDrafter.from_settings(settings, http_client=http_client)
    embedder = GeminiEmbedder.from_settings(settings, http_client=http_client)
    reranker = OptionalApiReranker.from_settings(settings, http_client=http_client)
    jwt_verifier = SupabaseJwtVerifier(
        jwt_secret=settings.supabase_jwt_secret,
        supabase_url=settings.supabase_url,
    )
    checkpointer: BaseCheckpointSaver[Any] = MemorySaver()
    intake_graph = build_intake_graph(
        IntakeDeps(transcriber=transcriber, drafter=drafter),
        checkpointer=checkpointer,
    )
    return AppServices(
        tmdb_lookup=tmdb_lookup,
        storage=storage,
        transcriber=transcriber,
        drafter=drafter,
        embedder=embedder,
        reranker=reranker,
        checkpointer=checkpointer,
        intake_graph=intake_graph,
        jwt_verifier=jwt_verifier,
    )


def get_services(request: Request) -> AppServices:
    """FastAPI dependency returning the app's configured AppServices."""
    services: AppServices = request.app.state.services
    return services
