"""Cloud transcription and caption fetch adapter implementing TranscriberProtocol."""

import ipaddress
import socket
from collections.abc import Awaitable, Callable
from typing import Self
from urllib.parse import urlparse

import httpx

from app.config import Settings
from app.domain.enums.source_type import SourceType
from app.services.http_retry import request_with_retry

UNREADABLE_URL_MESSAGE = (
    "Could not read this link. Paste the transcript or upload a short voice note instead."
)
TRANSCRIPTION_UNAVAILABLE_MESSAGE = (
    "Transcription is temporarily unavailable. "
    "Your submission is saved as a draft so you can retry."
)

_GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
_DEEPGRAM_LISTEN_URL = "https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&punctuate=true"

_MIME_TO_EXT: dict[str, str] = {
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/mp4": ".m4a",
    "audio/webm": ".webm",
}

CaptionFetcher = Callable[[str], Awaitable[str]]
AudioFetcher = Callable[[str], Awaitable[tuple[bytes, str]]]


class TranscriptionError(RuntimeError):
    """Base error for source ingestion and transcription failures."""


class UnreadableSourceError(TranscriptionError):
    """Raised when a URL is private, invalid, missing captions, or returns HTML."""


class TranscriptionUnavailableError(TranscriptionError):
    """Raised when cloud transcription fails or hits rate limits after bounded retries."""


class TranscriptionNotConfiguredError(TranscriptionUnavailableError):
    """Raised when neither Groq nor Deepgram credentials are configured."""


def _normalize_mime(content_type: str) -> str:
    return content_type.split(";", 1)[0].strip().lower()


def _is_safe_public_url(url: str, *, resolve_dns: bool) -> bool:
    """Block non-HTTP schemes, localhost, and private/internal IPs (SSRF protection)."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        return False

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname or hostname == "localhost" or hostname.endswith((".localhost", ".local")):
        return False

    # Reject literal private, loopback, link-local (e.g. cloud metadata 169.254.169.254),
    # multicast, and reserved IP addresses before making any outbound HTTP request.
    try:
        addr = ipaddress.ip_address(hostname)
        return addr.is_global
    except ValueError:
        pass

    if not resolve_dns:
        return True

    try:
        infos = socket.getaddrinfo(hostname, None)
    except socket.gaierror:
        return False

    resolved_ips = {info[4][0] for info in infos if info[4]}
    if not resolved_ips:
        return False
    for raw_ip in resolved_ips:
        try:
            if not ipaddress.ip_address(raw_ip).is_global:
                return False
        except ValueError:
            return False
    return True


def _extract_deepgram_transcript(payload: object) -> str:
    if not isinstance(payload, dict):
        return ""
    results = payload.get("results")
    if not isinstance(results, dict):
        return ""
    channels = results.get("channels")
    if not isinstance(channels, list) or not channels:
        return ""
    first_channel = channels[0]
    if not isinstance(first_channel, dict):
        return ""
    alternatives = first_channel.get("alternatives")
    if not isinstance(alternatives, list) or not alternatives:
        return ""
    first_alt = alternatives[0]
    if not isinstance(first_alt, dict):
        return ""
    transcript = first_alt.get("transcript")
    return transcript.strip() if isinstance(transcript, str) else ""


class CloudTranscriber:
    """Ingests pasted text, readable caption URLs, or cloud-transcribed voice notes."""

    def __init__(
        self,
        *,
        groq_api_key: str = "",
        deepgram_api_key: str = "",
        http_client: httpx.AsyncClient | None = None,
        caption_fetcher: CaptionFetcher | None = None,
        audio_fetcher: AudioFetcher | None = None,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
    ) -> None:
        self._groq_api_key = groq_api_key.strip()
        self._deepgram_api_key = deepgram_api_key.strip()
        self._http_client = http_client
        self._caption_fetcher = caption_fetcher
        self._audio_fetcher = audio_fetcher
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
        caption_fetcher: CaptionFetcher | None = None,
        audio_fetcher: AudioFetcher | None = None,
    ) -> Self:
        return cls(
            groq_api_key=settings.groq_api_key,
            deepgram_api_key=settings.deepgram_api_key,
            http_client=http_client,
            caption_fetcher=caption_fetcher,
            audio_fetcher=audio_fetcher,
        )

    async def transcribe(
        self,
        *,
        source_type: SourceType,
        source_url: str | None = None,
        source_text: str | None = None,
        audio_storage_key: str | None = None,
    ) -> str:
        if source_type == SourceType.TEXT:
            text = (source_text or "").strip()
            if not text:
                raise UnreadableSourceError("Transcript text is empty. Paste text to continue.")
            return text

        if source_type == SourceType.URL:
            return await self._ingest_url(source_url or "")

        if source_type == SourceType.AUDIO:
            return await self._transcribe_audio(audio_storage_key or "")

        raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)

    async def _ingest_url(self, raw_url: str) -> str:
        url = raw_url.strip()
        resolve_dns = self._http_client is None and self._caption_fetcher is None
        if not _is_safe_public_url(url, resolve_dns=resolve_dns):
            raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)

        if self._caption_fetcher is not None:
            try:
                transcript = (await self._caption_fetcher(url)).strip()
            except UnreadableSourceError:
                # Preserve specific reasons (e.g. YouTube IP block vs non-YouTube URL).
                raise
            except Exception as exc:
                raise UnreadableSourceError(UNREADABLE_URL_MESSAGE) from exc
            if not transcript:
                raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)
            return transcript

        try:
            # Disable redirects so a public link cannot bounce us to an internal IP.
            if self._http_client is not None:
                response = await self._http_client.get(url, timeout=10.0, follow_redirects=False)
            else:
                async with httpx.AsyncClient() as client:
                    response = await client.get(url, timeout=10.0, follow_redirects=False)
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            raise UnreadableSourceError(UNREADABLE_URL_MESSAGE) from exc

        if response.status_code >= 300:
            raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)

        content_type = _normalize_mime(response.headers.get("content-type", ""))
        # Refuse raw HTML pages instead of feeding markup noise into the drafter.
        if content_type in {"text/html", "application/xhtml+xml"}:
            raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)

        text = response.text.strip()
        if not text:
            raise UnreadableSourceError(UNREADABLE_URL_MESSAGE)
        return text

    async def _transcribe_audio(self, storage_key: str) -> str:
        if not self._groq_api_key and not self._deepgram_api_key:
            raise TranscriptionNotConfiguredError("Transcription API key is not configured.")

        if not storage_key.strip() or self._audio_fetcher is None:
            raise TranscriptionUnavailableError(TRANSCRIPTION_UNAVAILABLE_MESSAGE)

        audio_bytes, content_type = await self._audio_fetcher(storage_key.strip())
        mime = _normalize_mime(content_type)
        ext = _MIME_TO_EXT.get(mime, ".webm")

        if self._groq_api_key:
            return await self._transcribe_with_groq(audio_bytes, mime, ext)
        return await self._transcribe_with_deepgram(audio_bytes, mime)

    async def _transcribe_with_groq(self, audio_bytes: bytes, mime: str, ext: str) -> str:
        headers = {"Authorization": f"Bearer {self._groq_api_key}"}
        files = {"file": (f"voice_note{ext}", audio_bytes, mime)}
        data = {"model": "whisper-large-v3-turbo"}

        response = await request_with_retry(
            send=lambda client: client.post(
                _GROQ_TRANSCRIBE_URL, headers=headers, files=files, data=data, timeout=30.0
            ),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=TranscriptionUnavailableError,
            unavailable_message=TRANSCRIPTION_UNAVAILABLE_MESSAGE,
        )

        try:
            payload = response.json()
        except ValueError as exc:
            raise TranscriptionUnavailableError(TRANSCRIPTION_UNAVAILABLE_MESSAGE) from exc

        text = payload.get("text") if isinstance(payload, dict) else None
        if not isinstance(text, str) or not text.strip():
            raise TranscriptionUnavailableError(TRANSCRIPTION_UNAVAILABLE_MESSAGE)
        return text.strip()

    async def _transcribe_with_deepgram(self, audio_bytes: bytes, mime: str) -> str:
        headers = {
            "Authorization": f"Token {self._deepgram_api_key}",
            "Content-Type": mime,
        }

        response = await request_with_retry(
            send=lambda client: client.post(
                _DEEPGRAM_LISTEN_URL, headers=headers, content=audio_bytes, timeout=30.0
            ),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=TranscriptionUnavailableError,
            unavailable_message=TRANSCRIPTION_UNAVAILABLE_MESSAGE,
        )

        try:
            payload = response.json()
        except ValueError as exc:
            raise TranscriptionUnavailableError(TRANSCRIPTION_UNAVAILABLE_MESSAGE) from exc

        text = _extract_deepgram_transcript(payload)
        if not text:
            raise TranscriptionUnavailableError(TRANSCRIPTION_UNAVAILABLE_MESSAGE)
        return text
