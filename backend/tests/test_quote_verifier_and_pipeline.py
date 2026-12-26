"""Tests for quote verifier, cloud transcriber, Gemini drafter, and 4-step intake graph."""

import json
from typing import Any

import httpx
import pytest
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command

from app.config import Settings
from app.domain.enums import Department, NoteStatus, SourceType
from app.domain.schemas import DraftNotePayload, QuoteItem
from app.pipeline.graph import build_intake_graph
from app.pipeline.state import IntakeDeps
from app.services.gemini_drafter import (
    DraftingNotConfiguredError,
    DraftingUnavailableError,
    GeminiNoteDrafter,
)
from app.services.quote_verifier import verify_quotes
from app.services.transcription import (
    UNREADABLE_URL_MESSAGE,
    CloudTranscriber,
    TranscriptionNotConfiguredError,
    TranscriptionUnavailableError,
    UnreadableSourceError,
)
from app.services.youtube_captions import YouTubeCaptionsBlockedError


def _sample_draft(quotes: list[QuoteItem] | None = None) -> DraftNotePayload:
    return DraftNotePayload(
        title="One lamp night interior",
        department=Department.LIGHTING,
        problem="The night apartment scene looked flat with overhead fluorescents.",
        failed_attempt="We bounced an LED panel off the ceiling and lost all contrast.",
        fix="We turned off the overheads and used one practical tungsten lamp near the window.",
        lesson="Start with one motivated light before adding fill.",
        tags=["night", "one lamp"],
        quotes=quotes
        if quotes is not None
        else [
            QuoteItem(
                quote="We turned off the overheads and lit it with one lamp.",
                start_ms=12_000,
                end_ms=16_000,
                verified=False,
            )
        ],
    )


class TestQuoteVerifier:
    def test_matches_exact_quote(self) -> None:
        transcript = "So we turned off the overheads and lit it with one lamp near the table."
        quotes = [
            QuoteItem(
                quote="we turned off the overheads and lit it with one lamp",
                start_ms=4_000,
                verified=False,
            )
        ]

        checked, mismatched = verify_quotes(quotes, transcript)

        assert checked[0].verified is True
        assert mismatched == []
        # Must not mutate the original QuoteItem instance.
        assert quotes[0].verified is False

    def test_accepts_harmless_punctuation_casing_whitespace_and_smart_quotes(self) -> None:
        transcript = "Don’t cut on the blink — we held the shot, waited, and let it breathe."
        quotes = [
            QuoteItem(
                quote="don't cut on the blink   we held the shot waited and let it breathe!",
                start_ms=1_000,
            )
        ]

        checked, mismatched = verify_quotes(quotes, transcript)

        assert checked[0].verified is True
        assert mismatched == []

    def test_flags_fabricated_or_paraphrased_quote(self) -> None:
        transcript = "We used one practical bulb behind the curtain for the whole night shot."
        fake = "The studio paid for twelve giant cranes to light the room."
        quotes = [QuoteItem(quote=fake, start_ms=8_000)]

        checked, mismatched = verify_quotes(quotes, transcript)

        assert checked[0].verified is False
        assert mismatched == [fake]

    def test_uses_word_boundaries_to_avoid_partial_word_match(self) -> None:
        transcript = "The cat sat near the matte box."
        quotes = [QuoteItem(quote="at", start_ms=0)]

        checked, mismatched = verify_quotes(quotes, transcript)

        assert checked[0].verified is False
        assert mismatched == ["at"]

    def test_empty_transcript_marks_all_quotes_unverified(self) -> None:
        quote_text = "We kept the camera still."
        checked, mismatched = verify_quotes([QuoteItem(quote=quote_text, start_ms=0)], "   ")

        assert checked[0].verified is False
        assert mismatched == [quote_text]


class TestCloudTranscriber:
    async def test_text_source_returns_stripped_text_without_http(self) -> None:
        transcriber = CloudTranscriber()
        result = await transcriber.transcribe(
            source_type=SourceType.TEXT,
            source_text="  We moved the mic two feet closer.  ",
        )
        assert result == "We moved the mic two feet closer."

    @pytest.mark.parametrize(
        "url",
        [
            "ftp://example.com/interview.txt",
            "https://example.com/private-video",
        ],
    )
    async def test_unreadable_url_raises_plain_english_message(self, url: str) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(404, text="not found")

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(http_client=client)
            with pytest.raises(UnreadableSourceError, match=UNREADABLE_URL_MESSAGE):
                await transcriber.transcribe(source_type=SourceType.URL, source_url=url)

    async def test_html_url_without_caption_fetcher_raises_unreadable(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                content=b"<html><body>No captions</body></html>",
                headers={"content-type": "text/html; charset=utf-8"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(http_client=client)
            with pytest.raises(UnreadableSourceError, match=UNREADABLE_URL_MESSAGE):
                await transcriber.transcribe(
                    source_type=SourceType.URL,
                    source_url="https://youtube.com/watch?v=abc123",
                )

    async def test_url_uses_injected_caption_fetcher_when_provided(self) -> None:
        async def fake_fetcher(url: str) -> str:
            return f"Captions from {url}"

        transcriber = CloudTranscriber(caption_fetcher=fake_fetcher)
        result = await transcriber.transcribe(
            source_type=SourceType.URL,
            source_url="https://youtube.com/watch?v=abc123",
        )
        assert result == "Captions from https://youtube.com/watch?v=abc123"

    @pytest.mark.parametrize(
        "unsafe_url",
        [
            "http://127.0.0.1:8000/secret",
            "http://169.254.169.254/latest/meta-data/",
            "http://localhost/admin",
            "http://10.0.0.5/internal",
            "http://192.168.1.1/router",
            "http://printer.local/status",
            "http://[::1]:8000/secret",
        ],
    )
    async def test_blocks_ssrf_private_and_loopback_urls(self, unsafe_url: str) -> None:
        called = False

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal called
            called = True
            return httpx.Response(200, text="should never be fetched")

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(http_client=client)
            with pytest.raises(UnreadableSourceError, match=UNREADABLE_URL_MESSAGE):
                await transcriber.transcribe(source_type=SourceType.URL, source_url=unsafe_url)

        assert called is False

    async def test_url_does_not_follow_redirect_to_private_host(self) -> None:
        requested_urls: list[str] = []

        def handler(request: httpx.Request) -> httpx.Response:
            requested_urls.append(str(request.url))
            return httpx.Response(
                302,
                headers={"location": "http://127.0.0.1:8000/internal"},
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(http_client=client)
            with pytest.raises(UnreadableSourceError, match=UNREADABLE_URL_MESSAGE):
                await transcriber.transcribe(
                    source_type=SourceType.URL,
                    source_url="https://example.com/captions.txt",
                )

        assert requested_urls == ["https://example.com/captions.txt"]

    async def test_empty_text_raises_unreadable_source_error(self) -> None:
        transcriber = CloudTranscriber()
        with pytest.raises(UnreadableSourceError, match="empty"):
            await transcriber.transcribe(source_type=SourceType.TEXT, source_text="   ")

    async def test_audio_without_audio_fetcher_raises_unavailable(self) -> None:
        transcriber = CloudTranscriber(groq_api_key="groq-secret")
        with pytest.raises(TranscriptionUnavailableError, match="saved as a draft"):
            await transcriber.transcribe(
                source_type=SourceType.AUDIO,
                audio_storage_key="voice_note/memo.mp3",
            )

    async def test_deepgram_retries_on_503_and_exhausts_429(self) -> None:
        attempts = 0

        def retry_handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return httpx.Response(503, json={"error": "busy"})
            return httpx.Response(
                200,
                json={"results": {"channels": [{"alternatives": [{"transcript": "Ok."}]}]}},
            )

        async def fake_audio(storage_key: str) -> tuple[bytes, str]:
            return b"wav-bytes", "audio/wav"

        async with httpx.AsyncClient(transport=httpx.MockTransport(retry_handler)) as client:
            transcriber = CloudTranscriber(
                deepgram_api_key="dg-secret",
                http_client=client,
                audio_fetcher=fake_audio,
                max_retries=2,
            )
            assert (
                await transcriber.transcribe(
                    source_type=SourceType.AUDIO,
                    audio_storage_key="voice_note/memo.wav",
                )
                == "Ok."
            )
        assert attempts == 2

        attempts = 0

        def limit_handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"error": "rate limit"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(limit_handler)) as client:
            transcriber = CloudTranscriber(
                deepgram_api_key="dg-secret",
                http_client=client,
                audio_fetcher=fake_audio,
                max_retries=2,
            )
            with pytest.raises(TranscriptionUnavailableError, match="saved as a draft"):
                await transcriber.transcribe(
                    source_type=SourceType.AUDIO,
                    audio_storage_key="voice_note/memo.wav",
                )
        assert attempts == 3

    def test_from_settings_reads_transcription_keys(self) -> None:
        settings = Settings(_env_file=None, groq_api_key="groq-test", deepgram_api_key="dg-test")
        transcriber = CloudTranscriber.from_settings(settings)
        assert isinstance(transcriber, CloudTranscriber)

    async def test_audio_uses_groq_and_retries_on_503(self) -> None:
        attempts = 0
        seen_auth: str | None = None

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts, seen_auth
            attempts += 1
            seen_auth = request.headers.get("Authorization")
            if attempts == 1:
                return httpx.Response(503, json={"error": "busy"})
            return httpx.Response(200, json={"text": "We padded the walls with blankets."})

        async def fake_audio(storage_key: str) -> tuple[bytes, str]:
            assert storage_key == "voice_note/abc.webm"
            return b"fake-audio-bytes", "audio/webm"

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(
                groq_api_key="groq-secret",
                http_client=client,
                audio_fetcher=fake_audio,
                max_retries=2,
            )
            result = await transcriber.transcribe(
                source_type=SourceType.AUDIO,
                audio_storage_key="voice_note/abc.webm",
            )

        assert attempts == 2
        assert seen_auth == "Bearer groq-secret"
        assert result == "We padded the walls with blankets."

    async def test_audio_uses_deepgram_when_only_deepgram_key_set(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.headers["Authorization"] == "Token dg-secret"
            return httpx.Response(
                200,
                json={
                    "results": {
                        "channels": [
                            {"alternatives": [{"transcript": "We dropped the shutter angle."}]}
                        ]
                    }
                },
            )

        async def fake_audio(storage_key: str) -> tuple[bytes, str]:
            return b"wav-bytes", "audio/wav"

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(
                deepgram_api_key="dg-secret",
                http_client=client,
                audio_fetcher=fake_audio,
            )
            result = await transcriber.transcribe(
                source_type=SourceType.AUDIO,
                audio_storage_key="voice_note/memo.wav",
            )

        assert result == "We dropped the shutter angle."

    async def test_audio_exhausts_retries_on_429(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"error": "rate limit"})

        async def fake_audio(storage_key: str) -> tuple[bytes, str]:
            return b"bytes", "audio/mpeg"

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(
                groq_api_key="groq-secret",
                http_client=client,
                audio_fetcher=fake_audio,
                max_retries=2,
            )
            with pytest.raises(TranscriptionUnavailableError, match="saved as a draft"):
                await transcriber.transcribe(
                    source_type=SourceType.AUDIO,
                    audio_storage_key="voice_note/memo.mp3",
                )

        assert attempts == 3

    async def test_audio_does_not_retry_on_401(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(401, json={"error": "bad key"})

        async def fake_audio(storage_key: str) -> tuple[bytes, str]:
            return b"bytes", "audio/mpeg"

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            transcriber = CloudTranscriber(
                groq_api_key="bad-key",
                http_client=client,
                audio_fetcher=fake_audio,
                max_retries=2,
            )
            with pytest.raises(TranscriptionUnavailableError):
                await transcriber.transcribe(
                    source_type=SourceType.AUDIO,
                    audio_storage_key="voice_note/memo.mp3",
                )

        assert attempts == 1

    async def test_audio_without_api_key_raises_not_configured(self) -> None:
        transcriber = CloudTranscriber()
        with pytest.raises(TranscriptionNotConfiguredError, match="not configured"):
            await transcriber.transcribe(
                source_type=SourceType.AUDIO,
                audio_storage_key="voice_note/memo.mp3",
            )


class TestGeminiNoteDrafter:
    async def test_calls_gemini_with_header_key_and_parses_json_payload(self) -> None:
        seen_request: httpx.Request | None = None
        traces: list[dict[str, Any]] = []
        draft_json = _sample_draft().model_dump_json()

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal seen_request
            seen_request = request
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {"content": {"parts": [{"text": f"```json\n{draft_json}\n```"}]}}
                    ]
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(
                api_key="gem-secret",
                http_client=client,
                trace_callback=traces.append,
            )
            result = await drafter.draft(
                raw_transcript="We turned off the overheads and lit it with one lamp.",
                flagged_quotes=["Some old bad quote"],
            )

        assert seen_request is not None
        assert seen_request.headers["x-goog-api-key"] == "gem-secret"
        assert "gem-secret" not in str(seen_request.url)
        body = json.loads(seen_request.content.decode("utf-8"))
        prompt_text = body["contents"][0]["parts"][0]["text"]
        assert "Some old bad quote" in prompt_text
        assert result.department == Department.LIGHTING
        assert len(traces) == 1

    async def test_retries_on_503_then_succeeds(self) -> None:
        attempts = 0
        draft_json = _sample_draft().model_dump_json()

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return httpx.Response(503, json={"error": "overloaded"})
            return httpx.Response(
                200, json={"candidates": [{"content": {"parts": [{"text": draft_json}]}}]}
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(api_key="gem-secret", http_client=client, max_retries=2)
            result = await drafter.draft(raw_transcript="Sample transcript.")

        assert attempts == 2
        assert result.title == "One lamp night interior"

    async def test_exhausts_retries_on_429(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"error": "quota"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(api_key="gem-secret", http_client=client, max_retries=2)
            with pytest.raises(DraftingUnavailableError, match="saved as a draft"):
                await drafter.draft(raw_transcript="Sample transcript.")

        assert attempts == 3

    async def test_does_not_retry_on_401(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(401, json={"error": "unauthorized"})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(api_key="bad-key", http_client=client, max_retries=2)
            with pytest.raises(DraftingUnavailableError):
                await drafter.draft(raw_transcript="Sample transcript.")

        assert attempts == 1

    async def test_rejects_invalid_model_json(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200, json={"candidates": [{"content": {"parts": [{"text": "{bad json"}]}}]}
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(api_key="gem-secret", http_client=client)
            with pytest.raises(DraftingUnavailableError, match="valid draft"):
                await drafter.draft(raw_transcript="Sample transcript.")

    async def test_missing_api_key_raises_not_configured(self) -> None:
        drafter = GeminiNoteDrafter(api_key="")
        with pytest.raises(DraftingNotConfiguredError, match="not configured"):
            await drafter.draft(raw_transcript="Sample transcript.")

    async def test_failing_trace_callback_does_not_break_draft(self) -> None:
        draft_json = _sample_draft().model_dump_json()

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200, json={"candidates": [{"content": {"parts": [{"text": draft_json}]}}]}
            )

        def broken_trace(event: dict[str, Any]) -> None:
            raise RuntimeError("langfuse down")

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(
                api_key="gem-secret",
                http_client=client,
                trace_callback=broken_trace,
            )
            result = await drafter.draft(raw_transcript="Sample transcript.")

        assert result.title == "One lamp night interior"

    def test_from_settings_reads_gemini_key(self) -> None:
        settings = Settings(_env_file=None, gemini_api_key="gem-test")
        drafter = GeminiNoteDrafter.from_settings(settings)
        assert isinstance(drafter, GeminiNoteDrafter)


class _FakeTranscriber:
    def __init__(self, result: str = "", error: Exception | None = None) -> None:
        self.calls = 0
        self._result = result
        self._error = error

    async def transcribe(
        self,
        *,
        source_type: SourceType,
        source_url: str | None = None,
        source_text: str | None = None,
        audio_storage_key: str | None = None,
    ) -> str:
        self.calls += 1
        if self._error is not None:
            raise self._error
        return self._result


class _FakeDrafter:
    def __init__(
        self,
        drafts: list[DraftNotePayload] | None = None,
        error: Exception | None = None,
    ) -> None:
        self.calls = 0
        self.flagged_history: list[list[str] | None] = []
        self._drafts = drafts or []
        self._error = error

    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
    ) -> DraftNotePayload:
        self.calls += 1
        self.flagged_history.append(flagged_quotes)
        if self._error is not None:
            raise self._error
        idx = min(self.calls - 1, len(self._drafts) - 1)
        return self._drafts[idx]


class TestIntakeGraph:
    async def test_pauses_at_human_review_and_resumes_without_retranscribing(self) -> None:
        transcript = "We turned off the overheads and lit it with one lamp near the window."
        transcriber = _FakeTranscriber(result=transcript)
        drafter = _FakeDrafter(drafts=[_sample_draft()])
        checkpointer = MemorySaver()
        graph = build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=checkpointer,
        )
        config: Any = {"configurable": {"thread_id": "thread-happy"}}

        paused = await graph.ainvoke(
            {"source_type": SourceType.TEXT, "source_text": transcript},
            config=config,
        )

        assert "__interrupt__" in paused
        assert paused["status"] == NoteStatus.IN_REVIEW
        assert paused["draft"].quotes[0].verified is True
        assert transcriber.calls == 1
        assert drafter.calls == 1

        approved = _sample_draft().model_copy(update={"title": "Edited by human"})
        resumed = await graph.ainvoke(Command(resume=approved.model_dump()), config=config)

        assert resumed["status"] == NoteStatus.PUBLISHED
        assert resumed["approved_payload"].title == "Edited by human"
        # Resume must never re-run transcription or drafting.
        assert transcriber.calls == 1
        assert drafter.calls == 1

    async def test_retries_draft_at_most_once_and_preserves_unverified_quotes(self) -> None:
        transcript = "We moved the boom mic six inches higher."
        bad_quote = "We bought twelve new microphones."
        bad_draft = _sample_draft(quotes=[QuoteItem(quote=bad_quote, start_ms=2_000)])

        transcriber = _FakeTranscriber(result=transcript)
        drafter = _FakeDrafter(drafts=[bad_draft, bad_draft])
        graph = build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=MemorySaver(),
        )
        config: Any = {"configurable": {"thread_id": "thread-retry"}}

        paused = await graph.ainvoke(
            {"source_type": SourceType.TEXT, "source_text": transcript},
            config=config,
        )

        assert "__interrupt__" in paused
        # 1 initial draft + at most 1 retry = 2 calls total.
        assert drafter.calls == 2
        assert drafter.flagged_history == [None, [bad_quote]]
        assert paused["mismatched_quotes"] == [bad_quote]
        assert paused["draft"].quotes[0].verified is False
        assert paused["status"] == NoteStatus.IN_REVIEW

    async def test_unreadable_url_saves_draft_with_plain_message(self) -> None:
        transcriber = _FakeTranscriber(error=UnreadableSourceError(UNREADABLE_URL_MESSAGE))
        drafter = _FakeDrafter(drafts=[_sample_draft()])
        graph = build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=MemorySaver(),
        )
        config: Any = {"configurable": {"thread_id": "thread-bad-url"}}

        result = await graph.ainvoke(
            {
                "source_type": SourceType.URL,
                "source_url": "https://example.com/private",
            },
            config=config,
        )

        assert "__interrupt__" not in result
        assert result["status"] == NoteStatus.DRAFT
        assert result["error_message"] == UNREADABLE_URL_MESSAGE
        assert drafter.calls == 0

    async def test_transcription_429_saves_draft_safely(self) -> None:
        transcriber = _FakeTranscriber(
            error=TranscriptionUnavailableError(
                "Transcription is temporarily unavailable. "
                "Your submission is saved as a draft so you can retry."
            )
        )
        drafter = _FakeDrafter(drafts=[_sample_draft()])
        graph = build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=MemorySaver(),
        )
        config: Any = {"configurable": {"thread_id": "thread-stt-429"}}

        result = await graph.ainvoke(
            {"source_type": SourceType.AUDIO, "audio_storage_key": "voice_note/a.webm"},
            config=config,
        )

        assert "__interrupt__" not in result
        assert result["status"] == NoteStatus.DRAFT
        assert "saved as a draft" in result["error_message"]
        assert drafter.calls == 0

    async def test_gemini_429_keeps_transcript_and_saves_draft(self) -> None:
        transcript = "We shot at dusk using only streetlights."
        transcriber = _FakeTranscriber(result=transcript)
        drafter = _FakeDrafter(
            error=DraftingUnavailableError(
                "Could not draft this note right now. "
                "Your transcript is saved as a draft so you can retry."
            )
        )
        graph = build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=MemorySaver(),
        )
        config: Any = {"configurable": {"thread_id": "thread-gemini-429"}}

        result = await graph.ainvoke(
            {"source_type": SourceType.TEXT, "source_text": transcript},
            config=config,
        )

        assert "__interrupt__" not in result
        assert result["status"] == NoteStatus.DRAFT
        assert result["raw_transcript"] == transcript
        assert "saved as a draft" in result["error_message"]

    async def test_video_url_fallback_is_summary_only_and_sets_source_name(self) -> None:
        traces: list[dict[str, Any]] = []

        class _FakeVideoDrafter:
            def __init__(self) -> None:
                self.calls = 0

            async def draft_from_video_url(
                self, *, source_url: str, trace_id: str | None = None
            ) -> DraftNotePayload:
                self.calls += 1
                assert trace_id == "thread-yt-fallback"
                assert "D5H8Nfl-pGw" in source_url
                # Even if a model returns quotes, workflow must strip them in summary-only mode.
                return _sample_draft(
                    quotes=[
                        QuoteItem(
                            quote="We used sand screens.",
                            start_ms=135_000,
                            verified=True,
                        )
                    ]
                )

        async def _fake_oembed(url: str) -> dict[str, str]:
            return {"title": "Dune Sand Screen", "author_name": "Fame Focus"}

        transcriber = _FakeTranscriber(
            error=YouTubeCaptionsBlockedError(
                "YouTube blocked automatic caption access.",
                reason="YouTube blocked automatic caption access.",
            )
        )
        drafter = _FakeDrafter(drafts=[])
        video_drafter = _FakeVideoDrafter()
        graph = build_intake_graph(
            IntakeDeps(
                transcriber=transcriber,
                drafter=drafter,
                video_drafter=video_drafter,
                metadata_fetcher=_fake_oembed,
                trace_callback=traces.append,
            ),
            checkpointer=MemorySaver(),
        )
        config: Any = {"configurable": {"thread_id": "thread-yt-fallback"}}

        paused = await graph.ainvoke(
            {
                "source_type": SourceType.URL,
                "source_url": "https://www.youtube.com/watch?v=D5H8Nfl-pGw",
                "trace_id": "thread-yt-fallback",
            },
            config=config,
        )

        assert "__interrupt__" in paused
        assert paused["status"] == NoteStatus.IN_REVIEW
        assert paused["draft_mode"] == "video_url"
        assert paused["caption_fallback_reason"] == "YouTube blocked automatic caption access."
        assert paused["source_name"] == "Fame Focus"
        assert paused["draft"].source_name == "Fame Focus"
        assert paused["draft"].quotes == []
        assert paused["mismatched_quotes"] == []
        assert video_drafter.calls == 1
        assert drafter.calls == 0
        assert any(t["name"] == "ingest_source" and t["level"] == "WARNING" for t in traces)
        assert any(t["name"] == "verify_quotes" and t["mode"] == "video_url" for t in traces)

    async def test_video_url_drafter_sends_system_instruction_and_strips_quotes(self) -> None:
        seen_body: dict[str, Any] = {}
        draft_payload = _sample_draft(
            quotes=[
                QuoteItem(
                    quote="Sand screens match the light.",
                    start_ms=135_000,
                    verified=True,
                )
            ]
        )

        def handler(request: httpx.Request) -> httpx.Response:
            seen_body.update(json.loads(request.content.decode("utf-8")))
            return httpx.Response(
                200,
                json={
                    "modelVersion": "gemini-3.5-flash-lite",
                    "candidates": [
                        {"content": {"parts": [{"text": draft_payload.model_dump_json()}]}}
                    ],
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            drafter = GeminiNoteDrafter(api_key="gem-secret", http_client=client)
            result = await drafter.draft_from_video_url(
                source_url="https://www.youtube.com/watch?v=D5H8Nfl-pGw",
                trace_id="t-1",
            )

        assert "systemInstruction" in seen_body
        parts = seen_body["contents"][0]["parts"]
        assert parts[0]["fileData"]["fileUri"] == "https://www.youtube.com/watch?v=D5H8Nfl-pGw"
        assert result.quotes == []
