"""Tests for public YouTube caption URL extraction and timestamp formatting."""

import httpx
import pytest

from app.services.transcription import UnreadableSourceError
from app.services.youtube_captions import (
    YouTubeCaptionsBlockedError,
    extract_youtube_video_id,
    fetch_supadata_captions,
    fetch_youtube_captions,
    fetch_youtube_oembed,
    format_timestamp_ms,
    make_youtube_caption_fetcher,
)


class TestExtractYoutubeVideoId:
    @pytest.mark.parametrize(
        ("url", "expected"),
        [
            ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
            ("https://youtu.be/dQw4w9WgXcQ?t=42", "dQw4w9WgXcQ"),
            ("https://youtube.com/embed/abcDEF12345", "abcDEF12345"),
            ("https://www.youtube-nocookie.com/embed/abcDEF12345", "abcDEF12345"),
            ("https://m.youtube.com/shorts/shortID123", "shortID123"),
            ("https://theasc.com/article/dune-fear-is-the-mind-killer/", None),
            ("https://example.com/watch?v=dQw4w9WgXcQ", None),
            ("javascript:alert(1)", None),
        ],
    )
    def test_extracts_valid_youtube_ids_and_rejects_other_hosts(
        self,
        url: str,
        expected: str | None,
    ) -> None:
        assert extract_youtube_video_id(url) == expected


class TestFormatTimestamp:
    @pytest.mark.parametrize(
        ("seconds", "expected"),
        [
            (0.0, "[00:00]"),
            (65.9, "[01:05]"),
            (3723.0, "[01:02:03]"),
            (-5.0, "[00:00]"),
        ],
    )
    def test_formats_mm_ss_and_hh_mm_ss(self, seconds: float, expected: str) -> None:
        assert format_timestamp_ms(seconds) == expected


class TestFetchYoutubeCaptions:
    async def test_refuses_non_youtube_urls(self) -> None:
        with pytest.raises(UnreadableSourceError, match="Only public YouTube links"):
            await fetch_youtube_captions("https://theasc.com/article/dune/")

    async def test_formats_fetched_snippets_with_timestamps(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        monkeypatch.setattr(
            "app.services.youtube_captions._fetch_sync",
            lambda video_id: "[00:12] Hello crew\n[01:04] We bounced the light",
        )
        result = await fetch_youtube_captions("https://www.youtube.com/watch?v=abcDEF12345")
        assert result == "[00:12] Hello crew\n[01:04] We bounced the light"

    async def test_wraps_upstream_failures_in_unreadable_source_error(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        def _boom(video_id: str) -> str:
            raise RuntimeError("captions disabled")

        monkeypatch.setattr("app.services.youtube_captions._fetch_sync", _boom)
        with pytest.raises(UnreadableSourceError, match="Could not fetch captions") as exc_info:
            await fetch_youtube_captions("https://youtu.be/abcDEF12345")
        assert not isinstance(exc_info.value, YouTubeCaptionsBlockedError)

    async def test_classifies_ip_blocked_exception_clearly(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        class IpBlocked(RuntimeError):
            pass

        def _blocked(video_id: str) -> str:
            raise IpBlocked("blocked")

        monkeypatch.setattr("app.services.youtube_captions._fetch_sync", _blocked)
        with pytest.raises(YouTubeCaptionsBlockedError, match="YouTube blocked"):
            await fetch_youtube_captions("https://youtu.be/blockedVID1")

    async def test_supadata_formats_timestamped_segments_and_cache_reuses_result(
        self,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        calls = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            assert request.headers["x-api-key"] == "supa-key"
            return httpx.Response(
                200,
                json={
                    "content": [
                        {"text": "We used sand screens.", "offset": 12_000},
                        {"text": "Avoided blue spill.", "offset": 135_000},
                    ]
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            text = await fetch_supadata_captions(
                "https://www.youtube.com/watch?v=cacheVID123",
                api_key="supa-key",
                http_client=client,
            )
            assert text == "[00:12] We used sand screens.\n[02:15] Avoided blue spill."

            cached_fetcher = make_youtube_caption_fetcher(
                supadata_api_key="supa-key",
                http_client=client,
            )
            first = await cached_fetcher("https://www.youtube.com/watch?v=cacheVID123")
            second = await cached_fetcher("https://youtu.be/cacheVID123")

        assert first == second
        assert calls == 2

    async def test_fetch_youtube_oembed_returns_title_and_author(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={"title": "Dune Sand Screen", "author_name": "Fame Focus"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            meta = await fetch_youtube_oembed(
                "https://www.youtube.com/watch?v=D5H8Nfl-pGw",
                http_client=client,
            )
        assert meta == {"title": "Dune Sand Screen", "author_name": "Fame Focus"}
