"""Fetch public timestamped YouTube captions and oEmbed metadata safely."""

import asyncio
import logging
import re
import time
from collections.abc import Awaitable, Callable
from urllib.parse import parse_qs, urlparse

import httpx

from app.services.transcription import UnreadableSourceError

logger = logging.getLogger(__name__)

_YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,20}$")
_YT_PATH_RE = re.compile(r"^/(?:embed|shorts|live|v)/([A-Za-z0-9_-]{6,20})")
_YOUTUBE_HOSTS = frozenset(
    {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtube-nocookie.com",
        "www.youtube-nocookie.com",
        "youtu.be",
        "www.youtu.be",
    }
)
_SUPADATA_TRANSCRIPT_URL = "https://api.supadata.ai/v1/youtube/transcript"
_YOUTUBE_OEMBED_URL = "https://www.youtube.com/oembed"
_DEFAULT_CACHE_TTL_S = 3600.0


class YouTubeCaptionsBlockedError(UnreadableSourceError):
    """Raised when YouTube captions are blocked, rate-limited, or missing on a valid video."""

    def __init__(self, message: str, *, reason: str = "captions_unavailable") -> None:
        super().__init__(message)
        self.reason = reason


def extract_youtube_video_id(url: str) -> str | None:
    """Return the video ID for standard YouTube URLs, or None for any other link."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"}:
        return None
    host = (parsed.hostname or "").lower().rstrip(".")
    if host not in _YOUTUBE_HOSTS:
        return None

    if host.endswith("youtu.be"):
        candidate = parsed.path.lstrip("/").split("/", 1)[0]
        return candidate if _YT_ID_RE.match(candidate) else None

    if parsed.path == "/watch":
        values = parse_qs(parsed.query).get("v", [])
        if values and _YT_ID_RE.match(values[0]):
            return values[0]
        return None

    match = _YT_PATH_RE.match(parsed.path)
    return match.group(1) if match else None


def format_timestamp_ms(start_seconds: float) -> str:
    """Format seconds into `[MM:SS]` (or `[HH:MM:SS]` for long interviews)."""
    total_seconds = max(0, int(start_seconds))
    hours, rem = divmod(total_seconds, 3600)
    minutes, seconds = divmod(rem, 60)
    if hours > 0:
        return f"[{hours:02d}:{minutes:02d}:{seconds:02d}]"
    return f"[{minutes:02d}:{seconds:02d}]"


def _fetch_sync(video_id: str) -> str:
    from youtube_transcript_api import YouTubeTranscriptApi

    api = YouTubeTranscriptApi()
    fetched = api.fetch(video_id, languages=("en", "en-US", "en-GB"))
    lines: list[str] = []
    for snippet in fetched:
        text = " ".join(str(snippet.text).split())
        if not text:
            continue
        lines.append(f"{format_timestamp_ms(float(snippet.start))} {text}")
    return "\n".join(lines).strip()


def _format_supadata_segments(payload: object) -> str:
    if not isinstance(payload, dict):
        return ""
    content = payload.get("content")
    if isinstance(content, str):
        return content.strip()
    if not isinstance(content, list):
        return ""
    lines: list[str] = []
    for segment in content:
        if not isinstance(segment, dict):
            continue
        text = " ".join(str(segment.get("text") or "").split())
        if not text:
            continue
        offset_ms = segment.get("offset")
        start_s = float(offset_ms) / 1000.0 if isinstance(offset_ms, (int, float)) else 0.0
        lines.append(f"{format_timestamp_ms(start_s)} {text}")
    return "\n".join(lines).strip()


async def fetch_supadata_captions(
    url: str,
    *,
    api_key: str,
    http_client: httpx.AsyncClient | None = None,
) -> str:
    """Fetch timestamped English YouTube captions via Supadata when configured."""
    clean_key = api_key.strip()
    if not clean_key:
        return ""

    headers = {"x-api-key": clean_key}
    params = {"url": url.strip(), "lang": "en"}
    try:
        if http_client is not None and not http_client.is_closed:
            response = await http_client.get(
                _SUPADATA_TRANSCRIPT_URL, headers=headers, params=params, timeout=15.0
            )
        else:
            async with httpx.AsyncClient() as client:
                response = await client.get(
                    _SUPADATA_TRANSCRIPT_URL, headers=headers, params=params, timeout=15.0
                )
    except (httpx.TimeoutException, httpx.TransportError) as exc:
        logger.warning("Supadata caption fetch failed: %s", exc)
        return ""

    if response.status_code >= 400:
        logger.warning("Supadata caption fetch returned HTTP %s.", response.status_code)
        return ""

    try:
        payload = response.json()
    except ValueError:
        return ""
    return _format_supadata_segments(payload)


async def fetch_youtube_oembed(
    url: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> dict[str, str] | None:
    """Fetch free public YouTube video title and channel name via oEmbed."""
    if not extract_youtube_video_id(url):
        return None
    params = {"url": url.strip(), "format": "json"}
    try:
        if http_client is not None and not http_client.is_closed:
            response = await http_client.get(_YOUTUBE_OEMBED_URL, params=params, timeout=5.0)
        else:
            async with httpx.AsyncClient() as client:
                response = await client.get(_YOUTUBE_OEMBED_URL, params=params, timeout=5.0)
    except (httpx.TimeoutException, httpx.TransportError):
        return None

    if response.status_code != 200:
        return None
    try:
        payload = response.json()
    except ValueError:
        return None
    if not isinstance(payload, dict):
        return None
    title = str(payload.get("title") or "").strip()
    author_name = str(payload.get("author_name") or "").strip()
    if not title and not author_name:
        return None
    return {"title": title, "author_name": author_name}


_BLOCKED_ERRORS = frozenset({"IpBlocked", "RequestBlocked", "TooManyRequests"})
_MISSING_CAPTION_ERRORS = frozenset({"NoTranscriptFound", "TranscriptsDisabled"})
_UNWATCHABLE_ERRORS = frozenset(
    {"VideoUnavailable", "VideoUnplayable", "AgeRestricted", "InvalidVideoId"}
)


def _classify_youtube_error(exc: Exception) -> tuple[bool, str, str]:
    """Return (allow_video_fallback, short_reason, plain_message)."""
    name = type(exc).__name__
    if name in _BLOCKED_ERRORS:
        return (
            True,
            "YouTube blocked automatic caption access.",
            "YouTube blocked automatic caption access from this server. "
            "Paste the transcript or upload a short voice note instead.",
        )
    if name in _MISSING_CAPTION_ERRORS:
        return (
            True,
            "No public English captions were found.",
            "No public English captions were found for this video. "
            "Paste the transcript or upload a short voice note instead.",
        )
    if name in _UNWATCHABLE_ERRORS:
        return (
            False,
            "Video is private, deleted, or restricted.",
            "This YouTube video is private, deleted, or unavailable. "
            "Check the link, paste the transcript, or upload a voice note instead.",
        )
    return (
        False,
        "Could not fetch captions for this video.",
        "Could not fetch captions for this YouTube video. "
        "Paste the transcript or upload a short voice note instead.",
    )


async def fetch_youtube_captions(
    url: str,
    *,
    supadata_api_key: str = "",
    http_client: httpx.AsyncClient | None = None,
) -> str:
    """Fetch public English captions from a YouTube URL as `[MM:SS]` lines.

    Tries Supadata first when `supadata_api_key` is set, then falls back to running
    `youtube-transcript-api` in a worker thread so FastAPI's event loop stays free.
    Refuses non-YouTube URLs so we never scrape third-party articles.
    """
    video_id = extract_youtube_video_id(url)
    if not video_id:
        raise UnreadableSourceError(
            "Only public YouTube links can fetch captions automatically. "
            "Paste the transcript or upload a short voice note instead."
        )

    if supadata_api_key.strip():
        supadata_text = await fetch_supadata_captions(
            url, api_key=supadata_api_key, http_client=http_client
        )
        if supadata_text:
            return supadata_text

    try:
        transcript = await asyncio.to_thread(_fetch_sync, video_id)
    except UnreadableSourceError:
        raise
    except Exception as exc:
        allow_fallback, short_reason, message = _classify_youtube_error(exc)
        if allow_fallback:
            raise YouTubeCaptionsBlockedError(message, reason=short_reason) from exc
        raise UnreadableSourceError(message) from exc

    if not transcript:
        raise YouTubeCaptionsBlockedError(
            "No public English captions were found for this video. "
            "Paste the transcript or upload a short voice note instead.",
            reason="No public English captions were found.",
        )
    return transcript


def make_youtube_caption_fetcher(
    *,
    supadata_api_key: str = "",
    http_client: httpx.AsyncClient | None = None,
    ttl_seconds: float = _DEFAULT_CACHE_TTL_S,
) -> Callable[[str], Awaitable[str]]:
    """Build a cached caption fetcher so repeated submits of one video skip duplicate API calls."""
    cache: dict[str, tuple[float, str]] = {}

    async def _fetch(url: str) -> str:
        video_id = extract_youtube_video_id(url)
        if video_id:
            entry = cache.get(video_id)
            if entry is not None:
                expires_at, cached_text = entry
                if time.monotonic() < expires_at:
                    return cached_text
                cache.pop(video_id, None)

        transcript = await fetch_youtube_captions(
            url,
            supadata_api_key=supadata_api_key,
            http_client=http_client,
        )
        if video_id and transcript:
            cache[video_id] = (time.monotonic() + ttl_seconds, transcript)
        return transcript

    return _fetch
