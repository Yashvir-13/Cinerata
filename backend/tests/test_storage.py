"""Tests for upload validation, safe UUID object keys, and Supabase signed upload URLs."""

import re

import httpx
import pytest

from app.config import Settings
from app.services.providers import StorageProtocol
from app.services.storage import (
    MAX_IMAGE_BYTES,
    MAX_MEDIA_BYTES,
    StorageNotConfiguredError,
    StorageUnavailableError,
    StorageValidationError,
    SupabaseStorageService,
    build_object_key,
    resolve_note_cover,
    validate_presign_request,
)


class TestValidatePresignRequest:
    @pytest.mark.parametrize(
        ("filename", "content_type", "size_bytes", "purpose"),
        [
            ("frame_before.jpg", "image/jpeg", 1024, "image"),
            ("frame_after.png", "image/png", MAX_IMAGE_BYTES, "image"),
            ("bts.webp", "image/webp", 512_000, "image"),
            ("scene_clip.mp4", "video/mp4", MAX_MEDIA_BYTES, "clip"),
            ("scene_clip.mov", "video/quicktime", 12_000_000, "clip"),
            ("memo.mp3", "audio/mpeg", 4_000_000, "voice_note"),
            ("memo.wav", "audio/wav", MAX_MEDIA_BYTES, "voice_note"),
            ("memo.m4a", "audio/mp4", 2_000_000, "voice_note"),
            ("memo.webm", "audio/webm", 1_500_000, "voice_note"),
            # Browser MediaRecorder commonly appends codec parameters to WebM audio.
            ("memo.webm", "audio/webm; codecs=opus", 1_500_000, "voice_note"),
            # Mixed case and surrounding spaces should normalize cleanly.
            ("FRAME.PNG", " Image/PNG ", 4096, "image"),
            # Double dots inside a normal filename are harmless once slashes are blocked.
            ("take..01.jpg", "image/jpeg", 2048, "image"),
        ],
    )
    def test_accepts_allowed_types_within_size_limits(
        self,
        filename: str,
        content_type: str,
        size_bytes: int,
        purpose: str,
    ) -> None:
        validate_presign_request(filename, content_type, size_bytes, purpose)

    def test_rejects_oversized_image(self) -> None:
        with pytest.raises(StorageValidationError, match="15 MB"):
            validate_presign_request("big.png", "image/png", MAX_IMAGE_BYTES + 1, "image")

    @pytest.mark.parametrize(
        ("filename", "content_type", "purpose"),
        [
            ("big.mp4", "video/mp4", "clip"),
            ("big.wav", "audio/wav", "voice_note"),
        ],
    )
    def test_rejects_oversized_clip_and_voice_note(
        self,
        filename: str,
        content_type: str,
        purpose: str,
    ) -> None:
        with pytest.raises(StorageValidationError, match="50 MB"):
            validate_presign_request(filename, content_type, MAX_MEDIA_BYTES + 1, purpose)

    @pytest.mark.parametrize("size_bytes", [0, -10])
    def test_rejects_empty_or_negative_size(self, size_bytes: int) -> None:
        with pytest.raises(StorageValidationError, match="empty"):
            validate_presign_request("frame.jpg", "image/jpeg", size_bytes, "image")

    @pytest.mark.parametrize(
        ("filename", "content_type", "purpose"),
        [
            ("payload.exe", "application/x-msdownload", "image"),
            ("page.html", "text/html", "image"),
            ("page.html", "text/html", "clip"),
            ("page.html", "text/html", "voice_note"),
            ("clip.mp4", "video/mp4", "image"),
            ("photo.jpg", "image/jpeg", "voice_note"),
            ("memo.mp3", "audio/mpeg", "clip"),
        ],
    )
    def test_rejects_disallowed_or_mismatched_mime_type(
        self,
        filename: str,
        content_type: str,
        purpose: str,
    ) -> None:
        with pytest.raises(StorageValidationError, match="not supported"):
            validate_presign_request(filename, content_type, 1024, purpose)

    @pytest.mark.parametrize(
        "filename",
        [
            "../secret.png",
            "..\\secret.png",
            "..",
            ".",
            "folder/../secret.png",
            "folder/secret.png",
            "folder\\secret.png",
            "",
            "   ",
            "bad\x00.png",
        ],
    )
    def test_rejects_unsafe_filenames(self, filename: str) -> None:
        with pytest.raises(StorageValidationError, match="filename"):
            validate_presign_request(filename, "image/jpeg", 1024, "image")

    def test_rejects_unknown_purpose(self) -> None:
        with pytest.raises(StorageValidationError, match="purpose"):
            validate_presign_request("frame.jpg", "image/jpeg", 1024, "poster")


class TestBuildObjectKey:
    @pytest.mark.parametrize(
        ("purpose", "content_type", "expected_ext"),
        [
            ("image", "image/jpeg", ".jpg"),
            ("image", "image/png", ".png"),
            ("image", "image/webp", ".webp"),
            ("clip", "video/mp4", ".mp4"),
            ("clip", "video/quicktime", ".mov"),
            ("voice_note", "audio/mpeg", ".mp3"),
            ("voice_note", "audio/wav", ".wav"),
            ("voice_note", "audio/mp4", ".m4a"),
            ("voice_note", "audio/webm", ".webm"),
            ("voice_note", "audio/webm; codecs=opus", ".webm"),
        ],
    )
    def test_generates_safe_uuid_key_matching_mime_extension(
        self,
        purpose: str,
        content_type: str,
        expected_ext: str,
    ) -> None:
        key = build_object_key(purpose, content_type)
        pattern = rf"^{purpose}/[0-9a-f]{{32}}{re.escape(expected_ext)}$"
        assert re.match(pattern, key), f"Unexpected key format: {key}"

    def test_each_call_generates_a_unique_key(self) -> None:
        first = build_object_key("image", "image/png")
        second = build_object_key("image", "image/png")
        assert first != second

    def test_rejects_disallowed_mime_type(self) -> None:
        with pytest.raises(StorageValidationError, match="not supported"):
            build_object_key("image", "text/html")


class TestSupabaseStorageService:
    def test_matches_storage_protocol(self) -> None:
        service = SupabaseStorageService(
            supabase_url="https://example.supabase.co",
            service_key="service-role-key",
            bucket="cinerata-media",
        )
        # Runtime structural check confirms the class satisfies StorageProtocol.
        protocol_ref: StorageProtocol = service
        assert protocol_ref.public_url("image/abc.png") == (
            "https://example.supabase.co/storage/v1/object/public/cinerata-media/image/abc.png"
        )

    def test_from_settings_reads_supabase_config(self) -> None:
        settings = Settings(
            supabase_url="https://proj.supabase.co/",
            supabase_service_key="secret",
            supabase_storage_bucket="cinerata-media",
        )
        service = SupabaseStorageService.from_settings(settings)
        assert service.public_url("clip/123.mp4") == (
            "https://proj.supabase.co/storage/v1/object/public/cinerata-media/clip/123.mp4"
        )

    async def test_presign_put_calls_supabase_sign_endpoint_and_joins_relative_url(self) -> None:
        seen_request: httpx.Request | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(
                200,
                json={
                    "url": "/object/upload/sign/cinerata-media/image/abc.png?token=signed-tok",
                    "token": "signed-tok",
                },
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co/",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            signed_url = await service.presign_put("image/abc.png", "image/png", expires_s=600)

        assert seen_request is not None
        assert seen_request.method == "POST"
        assert str(seen_request.url) == (
            "https://proj.supabase.co/storage/v1/object/upload/sign/cinerata-media/image/abc.png"
        )
        assert seen_request.headers["apikey"] == "service-secret"
        assert seen_request.headers["Authorization"] == "Bearer service-secret"
        assert seen_request.headers["x-upsert"] == "false"
        assert signed_url == (
            "https://proj.supabase.co/storage/v1/object/upload/sign/"
            "cinerata-media/image/abc.png?token=signed-tok"
        )

    async def test_presign_put_omits_bearer_header_for_sb_secret_key(self) -> None:
        seen_request: httpx.Request | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(
                200,
                json={"url": "/object/upload/sign/cinerata-media/image/abc.png?token=tok"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="sb_secret_new_style_key",
                bucket="cinerata-media",
                http_client=http_client,
            )
            await service.presign_put("image/abc.png", "image/png")

        assert seen_request is not None
        assert seen_request.headers["apikey"] == "sb_secret_new_style_key"
        assert "Authorization" not in seen_request.headers

    async def test_presign_put_returns_absolute_url_unchanged(self) -> None:
        absolute = "https://cdn.example.com/upload/abc.png?sig=1"

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"url": absolute})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            signed_url = await service.presign_put("image/abc.png", "image/png")

        assert signed_url == absolute

    async def test_presign_put_raises_not_configured_when_env_missing(self) -> None:
        service = SupabaseStorageService(
            supabase_url="",
            service_key="",
            bucket="cinerata-media",
        )
        with pytest.raises(StorageNotConfiguredError, match="not configured"):
            await service.presign_put("image/abc.png", "image/png")

    async def test_presign_put_rejects_traversal_key(self) -> None:
        service = SupabaseStorageService(
            supabase_url="https://proj.supabase.co",
            service_key="service-secret",
            bucket="cinerata-media",
        )
        with pytest.raises(StorageValidationError, match="key"):
            await service.presign_put("../other/file.png", "image/png")

    async def test_presign_put_raises_unavailable_on_http_error(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(503, json={"message": "storage down"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            with pytest.raises(StorageUnavailableError, match="temporarily unavailable"):
                await service.presign_put("image/abc.png", "image/png")

    async def test_presign_put_raises_unavailable_when_url_field_missing(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"token": "only-token"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            with pytest.raises(StorageUnavailableError, match="missing upload URL"):
                await service.presign_put("image/abc.png", "image/png")

    async def test_presign_put_raises_unavailable_on_network_error(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            raise httpx.ConnectError("connection reset", request=request)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
                max_retries=2,
            )
            with pytest.raises(StorageUnavailableError, match="temporarily unavailable"):
                await service.presign_put("image/abc.png", "image/png")

        # 1 initial attempt + 2 bounded retries = 3 total attempts.
        assert attempts == 3

    async def test_presign_put_retries_on_503_then_succeeds(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return httpx.Response(503, json={"message": "overloaded"})
            return httpx.Response(
                200,
                json={"url": "/object/upload/sign/cinerata-media/image/abc.png?token=ok"},
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
                max_retries=2,
            )
            signed_url = await service.presign_put("image/abc.png", "image/png")

        assert attempts == 2
        assert signed_url.endswith("?token=ok")

    async def test_presign_put_exhausts_retries_on_429(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"message": "rate limited"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
                max_retries=2,
            )
            with pytest.raises(StorageUnavailableError, match="temporarily unavailable"):
                await service.presign_put("image/abc.png", "image/png")

        assert attempts == 3

    @pytest.mark.parametrize("status_code", [400, 401, 403, 404])
    async def test_presign_put_does_not_retry_on_client_errors(self, status_code: int) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(status_code, json={"message": "rejected"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
                max_retries=2,
            )
            with pytest.raises(StorageUnavailableError, match="temporarily unavailable"):
                await service.presign_put("image/abc.png", "image/png")

        assert attempts == 1

    async def test_presign_put_rejects_non_positive_expiry(self) -> None:
        service = SupabaseStorageService(
            supabase_url="https://proj.supabase.co",
            service_key="service-secret",
            bucket="cinerata-media",
        )
        with pytest.raises(StorageValidationError, match="expiration"):
            await service.presign_put("image/abc.png", "image/png", expires_s=0)

    async def test_presign_put_raises_unavailable_on_invalid_json(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"not-json", headers={"content-type": "text/plain"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            with pytest.raises(StorageUnavailableError, match="invalid response"):
                await service.presign_put("image/abc.png", "image/png")

    def test_public_url_raises_not_configured_when_env_missing(self) -> None:
        service = SupabaseStorageService(
            supabase_url="",
            service_key="",
            bucket="cinerata-media",
        )
        with pytest.raises(StorageNotConfiguredError, match="not configured"):
            service.public_url("image/abc.png")

    def test_public_url_rejects_traversal_key(self) -> None:
        service = SupabaseStorageService(
            supabase_url="https://proj.supabase.co",
            service_key="service-secret",
            bucket="cinerata-media",
        )
        with pytest.raises(StorageValidationError, match="key"):
            service.public_url("../other/file.png")

    async def test_download_object_returns_bytes_and_content_type(self) -> None:
        seen_request: httpx.Request | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(
                200,
                content=b"fake-audio-bytes",
                headers={"content-type": "audio/webm; codecs=opus"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co/",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            data, mime = await service.download_object("voice_note/abc.webm")

        assert seen_request is not None
        assert seen_request.method == "GET"
        assert str(seen_request.url) == (
            "https://proj.supabase.co/storage/v1/object/cinerata-media/voice_note/abc.webm"
        )
        assert seen_request.headers["apikey"] == "service-secret"
        assert seen_request.headers["Authorization"] == "Bearer service-secret"
        assert data == b"fake-audio-bytes"
        assert mime == "audio/webm"

    async def test_download_object_omits_bearer_for_sb_secret_key(self) -> None:
        seen_request: httpx.Request | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(200, content=b"mp3", headers={"content-type": "audio/mpeg"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="sb_secret_new_key",
                bucket="cinerata-media",
                http_client=http_client,
            )
            await service.download_object("voice_note/abc.mp3")

        assert seen_request is not None
        assert "Authorization" not in seen_request.headers

    async def test_download_object_rejects_traversal_and_oversized_file(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                content=b"x" * (MAX_MEDIA_BYTES + 1),
                headers={"content-type": "audio/wav"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http_client:
            service = SupabaseStorageService(
                supabase_url="https://proj.supabase.co",
                service_key="service-secret",
                bucket="cinerata-media",
                http_client=http_client,
            )
            with pytest.raises(StorageValidationError, match="key"):
                await service.download_object("../secret.wav")
            with pytest.raises(StorageValidationError, match="50 MB"):
                await service.download_object("voice_note/too-big.wav")


class TestResolveNoteCover:
    def test_prefers_uploaded_still_over_youtube_backdrop_and_poster(self) -> None:
        url, is_poster = resolve_note_cover(
            media_json=[{"kind": "after", "storage_key": "https://cdn.example/after.jpg"}],
            poster_url="https://image.tmdb.org/t/p/w342/poster.jpg",
            backdrop_url="https://image.tmdb.org/t/p/w1280/backdrop.jpg",
            source_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        )
        assert url == "https://cdn.example/after.jpg"
        assert is_poster is False

    def test_prefers_youtube_thumbnail_over_backdrop(self) -> None:
        url, is_poster = resolve_note_cover(
            media_json=[],
            poster_url="https://image.tmdb.org/t/p/w342/poster.jpg",
            backdrop_url="https://image.tmdb.org/t/p/w1280/backdrop.jpg",
            source_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        )
        assert url == "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        assert is_poster is False

    def test_prefers_native_backdrop_over_poster_without_poster_flag(self) -> None:
        url, is_poster = resolve_note_cover(
            media_json=[],
            poster_url="https://image.tmdb.org/t/p/w342/poster.jpg",
            backdrop_url="https://image.tmdb.org/t/p/w1280/backdrop.jpg",
        )
        assert url == "https://image.tmdb.org/t/p/w1280/backdrop.jpg"
        assert is_poster is False

    def test_falls_back_to_poster_with_is_poster_true(self) -> None:
        url, is_poster = resolve_note_cover(
            media_json=[],
            poster_url="https://image.tmdb.org/t/p/w342/poster.jpg",
            backdrop_url=None,
        )
        assert url == "https://image.tmdb.org/t/p/w342/poster.jpg"
        assert is_poster is True
