"""Fetch public timestamped YouTube captions without scraping copyrighted articles."""

import asyncio
import re
from urllib.parse import parse_qs, urlparse

from app.services.transcription import UnreadableSourceError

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


async def fetch_youtube_captions(url: str) -> str:
    """Fetch public English captions from a YouTube URL as `[MM:SS]` lines.

    Runs the synchronous `youtube-transcript-api` call in a worker thread so it never
    blocks FastAPI's event loop. Refuses non-YouTube URLs so we never scrape articles.
    """
    video_id = extract_youtube_video_id(url)
    if not video_id:
        raise UnreadableSourceError(
            "Only public YouTube links can fetch captions automatically. "
            "Paste the transcript or upload a short voice note instead."
        )

    try:
        transcript = await asyncio.to_thread(_fetch_sync, video_id)
    except UnreadableSourceError:
        raise
    except Exception as exc:
        raise UnreadableSourceError(
            "Could not fetch captions for this YouTube video. "
            "Paste the transcript or upload a short voice note instead."
        ) from exc

    if not transcript:
        raise UnreadableSourceError(
            "No public English captions were found for this video. "
            "Paste the transcript or upload a short voice note instead."
        )
    return transcript
