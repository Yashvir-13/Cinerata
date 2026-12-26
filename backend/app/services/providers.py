"""Narrow Protocol interfaces for external cloud providers."""

from typing import Any, Protocol

from app.domain.enums.source_type import SourceType
from app.domain.schemas.note import DraftNotePayload

# Using Python `Protocol` (structural typing) means any class with matching methods fits,
# without forcing inheritance. That makes swapping cloud vendors (e.g. Supabase Storage
# -> Cloudflare R2, or Deepgram -> Groq Whisper) a one-file change without touching routes.


class TranscriberProtocol(Protocol):
    """Fetches captions or transcribes uploaded audio into timestamped text."""

    async def transcribe(
        self,
        *,
        source_type: SourceType,
        source_url: str | None = None,
        source_text: str | None = None,
        audio_storage_key: str | None = None,
    ) -> str: ...


class DrafterProtocol(Protocol):
    """Structures a raw transcript into a 4-part Scene Note draft."""

    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
    ) -> DraftNotePayload: ...


class VideoUrlDrafterProtocol(Protocol):
    """Drafts a Scene Note directly from a public YouTube URL when captions are blocked."""

    async def draft_from_video_url(
        self,
        *,
        source_url: str,
        trace_id: str | None = None,
    ) -> DraftNotePayload: ...


class EmbedderProtocol(Protocol):
    """Turns text into a float vector for meaning-based search."""

    async def embed(self, text: str) -> list[float]: ...


class RerankerProtocol(Protocol):
    """Optionally re-orders hybrid search candidates by relevance."""

    async def rerank(
        self,
        *,
        query: str,
        documents: list[str],
        top_n: int,
    ) -> list[tuple[int, float]]: ...


class StorageProtocol(Protocol):
    """Creates presigned upload URLs and public download URLs for media files."""

    async def presign_put(self, key: str, content_type: str, expires_s: int = 600) -> str: ...

    def public_url(self, key: str) -> str: ...


class LookupProtocol(Protocol):
    """Searches an external film catalog (TMDB) for canonical titles, people, and credits."""

    async def search_films(self, query: str) -> list[dict[str, Any]]: ...

    async def search_people(self, query: str) -> list[dict[str, Any]]: ...

    async def get_film_credits(self, tmdb_id: int) -> list[dict[str, Any]]: ...
