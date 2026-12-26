"""Upload validation, safe UUID object keys, and Supabase Storage presigned uploads."""

import re
from dataclasses import dataclass
from typing import Self
from urllib.parse import quote
from uuid import uuid4

import httpx

from app.config import Settings
from app.services.http_retry import request_with_retry

MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_MEDIA_BYTES = 50 * 1024 * 1024


@dataclass(frozen=True)
class _PurposeRule:
    max_bytes: int
    size_label: str
    mime_to_ext: dict[str, str]


# Purpose-specific allowlists stop someone from uploading a 50 MB video under "image"
# or passing executable/HTML files that browsers could render unsafely.
_PURPOSE_RULES: dict[str, _PurposeRule] = {
    "image": _PurposeRule(
        max_bytes=MAX_IMAGE_BYTES,
        size_label="15 MB",
        mime_to_ext={
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
        },
    ),
    "clip": _PurposeRule(
        max_bytes=MAX_MEDIA_BYTES,
        size_label="50 MB",
        mime_to_ext={
            "video/mp4": ".mp4",
            "video/quicktime": ".mov",
        },
    ),
    "voice_note": _PurposeRule(
        max_bytes=MAX_MEDIA_BYTES,
        size_label="50 MB",
        mime_to_ext={
            "audio/mpeg": ".mp3",
            "audio/wav": ".wav",
            "audio/mp4": ".m4a",
            "audio/webm": ".webm",
        },
    ),
}


class StorageValidationError(ValueError):
    """Raised when an upload request violates type, size, or filename rules."""


class StorageUnavailableError(RuntimeError):
    """Raised when Supabase Storage fails or returns an unexpected response."""


class StorageNotConfiguredError(StorageUnavailableError):
    """Raised when Supabase Storage credentials are missing from environment settings."""


def _get_rule(purpose: str) -> tuple[str, _PurposeRule]:
    clean_purpose = purpose.strip().lower()
    rule = _PURPOSE_RULES.get(clean_purpose)
    if rule is None:
        raise StorageValidationError(
            "Unknown upload purpose. Use image, clip, or voice_note."
        )
    return clean_purpose, rule


def _validate_filename(filename: str) -> None:
    cleaned = filename.strip()
    # Reject folder separators, null bytes, and bare "."/".." entries while allowing
    # harmless double dots inside a real filename such as "take..01.jpg".
    if (
        not cleaned
        or cleaned in {".", ".."}
        or "\x00" in filename
        or "/" in filename
        or "\\" in filename
    ):
        raise StorageValidationError(
            "Invalid filename. Remove folders, slashes, or '.'/'..' path segments."
        )


def _normalize_mime(content_type: str) -> str:
    # Browser MediaRecorder often appends codec details (e.g. "audio/webm; codecs=opus").
    # Keep only the base MIME type before checking our allowlist.
    return content_type.split(";", 1)[0].strip().lower()


def _resolve_mime(purpose: str, content_type: str) -> tuple[str, _PurposeRule, str]:
    clean_purpose, rule = _get_rule(purpose)
    ext = rule.mime_to_ext.get(_normalize_mime(content_type))
    if ext is None:
        raise StorageValidationError(
            f"File type '{content_type}' is not supported for this upload."
        )
    return clean_purpose, rule, ext


def _validate_object_key(key: str) -> str:
    cleaned = key.strip()
    # Defense in depth: even though build_object_key produces safe UUID keys,
    # reject traversal characters here so callers cannot escape the bucket prefix.
    if (
        not cleaned
        or cleaned.startswith("/")
        or "\x00" in cleaned
        or "\\" in cleaned
        or ".." in cleaned.split("/")
    ):
        raise StorageValidationError("Invalid storage object key.")
    return cleaned


def validate_presign_request(
    filename: str,
    content_type: str,
    size_bytes: int,
    purpose: str,
) -> None:
    """Validate upload metadata before issuing a presigned upload URL."""
    _, rule, _ = _resolve_mime(purpose, content_type)
    _validate_filename(filename)

    if size_bytes <= 0:
        raise StorageValidationError("File must not be empty.")

    if size_bytes > rule.max_bytes:
        raise StorageValidationError(
            f"File is too large. Maximum allowed size is {rule.size_label}."
        )


def build_object_key(purpose: str, content_type: str) -> str:
    """Generate a UUID-based object key using only the validated purpose and MIME extension."""
    clean_purpose, _, ext = _resolve_mime(purpose, content_type)
    # Never copy user-supplied filenames into storage paths so path tricks and collisions
    # cannot happen even if a client sends something like "still.php.png".
    return f"{clean_purpose}/{uuid4().hex}{ext}"


_YOUTUBE_ID_RE = re.compile(
    r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/|live/)|youtube-nocookie\.com/embed/)([\w-]{6,20})"
)


def _youtube_thumbnail_url(url: str | None) -> str | None:
    if not url:
        return None
    match = _YOUTUBE_ID_RE.search(url)
    if not match:
        return None
    return f"https://i.ytimg.com/vi/{match.group(1)}/hqdefault.jpg"


def resolve_note_cover(
    media_json: list[dict[str, object]],
    poster_url: str | None,
    storage: object | None = None,
    source_url: str | None = None,
    source_embed_url: str | None = None,
    backdrop_url: str | None = None,
) -> tuple[str | None, bool]:
    """Pick the best visual cover: still, 16:9 backdrop, YouTube thumbnail, or 2:3 poster.

    Native TMDB backdrops stay clean and unwatermarked compared to YouTube thumbnails.
    Returns `(url, is_poster)` so the frontend frames widescreen art full-bleed
    and portrait TMDB posters uncropped on a plain mat (no derivative edits).
    """
    preferred_order = ("after", "bts", "before")
    chosen_key: str | None = None
    for target_kind in preferred_order:
        for item in media_json:
            if not isinstance(item, dict):
                continue
            kind = str(item.get("kind") or "").lower()
            raw_key = str(item.get("storage_key") or "").strip()
            if kind == target_kind and raw_key:
                chosen_key = raw_key
                break
        if chosen_key:
            break

    if chosen_key:
        if chosen_key.startswith(("http://", "https://", "/")):
            return chosen_key, False
        if storage is not None and hasattr(storage, "public_url"):
            try:
                resolved = str(storage.public_url(chosen_key))
                return resolved, False
            except Exception:
                # Fall back if Supabase Storage env vars are absent.
                pass

    if backdrop_url and backdrop_url.strip():
        return backdrop_url.strip(), False

    yt_thumb = _youtube_thumbnail_url(source_embed_url) or _youtube_thumbnail_url(source_url)
    if yt_thumb:
        return yt_thumb, False

    if poster_url and poster_url.strip():
        return poster_url.strip(), True
    return None, False


class SupabaseStorageService:
    """Supabase Storage adapter implementing StorageProtocol for easy R2 swap later."""

    def __init__(
        self,
        *,
        supabase_url: str,
        service_key: str,
        bucket: str,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
    ) -> None:
        self._base_url = supabase_url.strip().rstrip("/")
        self._service_key = service_key.strip()
        self._bucket = bucket.strip().strip("/")
        self._http_client = http_client
        self._max_retries = max_retries
        self._retry_delay_s = retry_delay_s

    @classmethod
    def from_settings(
        cls,
        settings: Settings,
        *,
        http_client: httpx.AsyncClient | None = None,
        max_retries: int = 2,
        retry_delay_s: float = 0.0,
    ) -> Self:
        """Build a storage service from typed application settings."""
        return cls(
            supabase_url=settings.supabase_url,
            service_key=settings.supabase_service_key,
            bucket=settings.supabase_storage_bucket,
            http_client=http_client,
            max_retries=max_retries,
            retry_delay_s=retry_delay_s,
        )

    def _ensure_configured(self) -> None:
        if not self._base_url or not self._service_key or not self._bucket:
            raise StorageNotConfiguredError("Supabase Storage is not configured")

    async def _post_sign(self, sign_url: str, headers: dict[str, str]) -> httpx.Response:
        return await request_with_retry(
            send=lambda client: client.post(sign_url, headers=headers, json={}, timeout=5.0),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=StorageUnavailableError,
            unavailable_message="Storage service is temporarily unavailable",
        )

    def _auth_headers(self) -> dict[str, str]:
        headers = {"apikey": self._service_key}
        # Newer `sb_secret_` keys must only be sent in `apikey`, never in `Authorization: Bearer`.
        # Legacy JWT `service_role` keys still expect `Authorization: Bearer`.
        if not self._service_key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {self._service_key}"
        return headers

    async def presign_put(self, key: str, content_type: str, expires_s: int = 600) -> str:
        """Create a one-time signed upload URL for the validated object key.

        Note: `content_type` and `expires_s` stay on this interface to match
        StorageProtocol (needed by S3/R2 adapters later). Supabase's upload-sign
        endpoint mints its own fixed-lifetime upload token and takes an empty JSON body.
        """
        self._ensure_configured()
        safe_key = _validate_object_key(key)
        if expires_s <= 0:
            raise StorageValidationError("Upload link expiration must be greater than zero.")

        encoded_key = quote(safe_key, safe="/")
        sign_url = (
            f"{self._base_url}/storage/v1/object/upload/sign/{self._bucket}/{encoded_key}"
        )
        headers = {
            **self._auth_headers(),
            # Keep upsert off so a random UUID key cannot silently overwrite an existing file.
            "x-upsert": "false",
        }

        response = await self._post_sign(sign_url, headers)

        try:
            payload = response.json()
        except ValueError as exc:
            raise StorageUnavailableError("Storage service returned an invalid response.") from exc

        raw_url = payload.get("url") if isinstance(payload, dict) else None
        if not isinstance(raw_url, str) or not raw_url.strip():
            raise StorageUnavailableError("Storage service returned a response missing upload URL.")

        if raw_url.startswith(("http://", "https://")):
            return raw_url
        return f"{self._base_url}/storage/v1/{raw_url.lstrip('/')}"

    async def download_object(self, key: str) -> tuple[bytes, str]:
        """Download an uploaded object's bytes and MIME type with bounded retry and size cap."""
        self._ensure_configured()
        safe_key = _validate_object_key(key)
        encoded_key = quote(safe_key, safe="/")
        object_url = f"{self._base_url}/storage/v1/object/{self._bucket}/{encoded_key}"
        headers = self._auth_headers()

        response = await request_with_retry(
            send=lambda client: client.get(object_url, headers=headers, timeout=30.0),
            http_client=self._http_client,
            max_retries=self._max_retries,
            retry_delay_s=self._retry_delay_s,
            error_factory=StorageUnavailableError,
            unavailable_message="Storage service is temporarily unavailable",
        )

        # Reject oversized objects before passing audio bytes onward to Whisper/Deepgram.
        if len(response.content) > MAX_MEDIA_BYTES:
            raise StorageValidationError("Stored file exceeds the 50 MB limit.")

        content_type = _normalize_mime(
            response.headers.get("content-type", "application/octet-stream")
        )
        return response.content, content_type or "application/octet-stream"

    def public_url(self, key: str) -> str:
        """Return the public read URL for an uploaded object in the configured bucket."""
        self._ensure_configured()
        safe_key = _validate_object_key(key)
        encoded_key = quote(safe_key, safe="/")
        return f"{self._base_url}/storage/v1/object/public/{self._bucket}/{encoded_key}"
