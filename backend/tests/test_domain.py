"""Tests for Cinerata domain enums, timestamp helpers, schemas, and config."""

import pytest
from pydantic import ValidationError

from app.config import Settings
from app.domain.enums import (
    BudgetTier,
    ChunkKind,
    ContributorKind,
    CreditRole,
    Department,
    MediaKind,
    NoteStatus,
    SourceType,
)
from app.domain.schemas import (
    CreditInput,
    DraftNotePayload,
    FilmInput,
    MediaItem,
    NoteDetailOut,
    QuoteItem,
    SearchResponse,
    SearchResultItem,
    SubmissionRequest,
)
from app.domain.timestamps import mmss_to_ms, ms_to_mmss


class TestEnums:
    def test_department_values(self) -> None:
        assert {d.value for d in Department} == {
            "directing",
            "writing",
            "production",
            "camera",
            "lighting",
            "production_design",
            "costume",
            "editing",
            "color",
            "sound",
            "music",
            "vfx",
            "budget",
        }

    def test_budget_tier_values(self) -> None:
        assert {b.value for b in BudgetTier} == {"no_budget", "low", "indie", "studio"}

    def test_credit_role_values(self) -> None:
        assert {r.value for r in CreditRole} == {
            "director",
            "writer",
            "producer",
            "cinematographer",
            "lighting",
            "camera",
            "editor",
            "colorist",
            "sound",
            "composer",
            "production_design",
            "costume",
            "vfx",
            "cast",
            "other",
        }

    def test_source_type_media_kind_status_chunk_values(self) -> None:
        assert {s.value for s in SourceType} == {"url", "audio", "text"}
        assert {m.value for m in MediaKind} == {"before", "after", "bts", "clip"}
        assert {n.value for n in NoteStatus} == {"draft", "in_review", "published"}
        assert {c.value for c in ChunkKind} == {
            "problem",
            "failed_attempt",
            "fix",
            "lesson",
            "quote",
        }
        assert {k.value for k in ContributorKind} == {"filmmaker", "community", "editorial"}


class TestTimestamps:
    def test_ms_to_mmss_formats_minutes_and_seconds(self) -> None:
        assert ms_to_mmss(0) == "00:00"
        assert ms_to_mmss(134_000) == "02:14"

    def test_ms_to_mmss_formats_hours_when_needed(self) -> None:
        assert ms_to_mmss(3_725_000) == "1:02:05"

    def test_ms_to_mmss_rejects_negative_values(self) -> None:
        with pytest.raises(ValueError):
            ms_to_mmss(-1)

    def test_mmss_to_ms_parses_mmss_and_hmmss(self) -> None:
        assert mmss_to_ms("00:00") == 0
        assert mmss_to_ms("04:38") == 278_000
        assert mmss_to_ms("1:02:05") == 3_725_000

    @pytest.mark.parametrize("bad", ["", "-01:00", "02:75", "abc", "1:2:3:4", "02:"])
    def test_mmss_to_ms_rejects_malformed_inputs(self, bad: str) -> None:
        with pytest.raises(ValueError):
            mmss_to_ms(bad)


class TestSchemas:
    def test_quote_item_rejects_negative_or_inverted_timestamps(self) -> None:
        with pytest.raises(ValidationError):
            QuoteItem(quote="We used one lamp.", start_ms=-10, end_ms=5000)

        with pytest.raises(ValidationError):
            QuoteItem(quote="We used one lamp.", start_ms=5000, end_ms=2000)

    def test_media_item_rejects_negative_start_ms_or_invalid_kind(self) -> None:
        with pytest.raises(ValidationError):
            MediaItem(storage_key="notes/abc/before.jpg", kind=MediaKind.BEFORE, start_ms=-1)

        with pytest.raises(ValidationError):
            MediaItem.model_validate(
                {"storage_key": "notes/abc/frame.jpg", "kind": "poster", "start_ms": 0}
            )

    @pytest.mark.parametrize("field", ["problem", "fix"])
    def test_draft_note_payload_rejects_empty_or_whitespace_sections(self, field: str) -> None:
        data: dict[str, object] = {
            "title": "One-lamp stairwell scene",
            "department": Department.LIGHTING,
            "problem": "Stairwell was too dark for a wide shot.",
            "failed_attempt": None,
            "fix": "Put a single practical bulb on the second landing.",
            "lesson": None,
            "tags": ["one-lamp", "night"],
            "quotes": [
                {
                    "quote": "Start with one motivated source.",
                    "start_ms": 134_000,
                    "end_ms": 140_000,
                    "verified": True,
                }
            ],
        }
        data[field] = "   "
        with pytest.raises(ValidationError):
            DraftNotePayload.model_validate(data)

    def test_draft_note_payload_allows_optional_failed_attempt_and_lesson(self) -> None:
        payload = DraftNotePayload(
            title="One-lamp stairwell scene",
            department=Department.LIGHTING,
            problem="Stairwell was too dark for a wide shot.",
            failed_attempt=None,
            fix="Put a single practical bulb on the second landing.",
            lesson=None,
        )
        assert payload.failed_attempt is None
        assert payload.lesson is None

    def test_submission_and_response_contracts_instantiate(self) -> None:
        film = FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW)
        credit = CreditInput(name="Priya Nair", role=CreditRole.DIRECTOR)
        req = SubmissionRequest(
            film=film,
            credits=[credit],
            source_type=SourceType.TEXT,
            source_text="We used one lamp on the landing.",
        )
        assert req.film.title == "Harbor Line"
        assert req.submitted_by_kind == ContributorKind.COMMUNITY
        assert req.submitted_by_name is None

        note = NoteDetailOut(
            id="00000000-0000-0000-0000-000000000001",
            slug="one-lamp-stairwell",
            title="One-lamp stairwell scene",
            department=Department.LIGHTING,
            problem="Stairwell was too dark.",
            failed_attempt="Flat LED bounce killed shadows.",
            fix="Single practical bulb on the second landing.",
            lesson="Motivated light beats broad fill.",
            tags=["one-lamp"],
            quotes=[],
            media=[],
            source_type=SourceType.TEXT,
            source_url=None,
            status=NoteStatus.PUBLISHED,
            submitted_by_kind=ContributorKind.EDITORIAL,
            submitted_by_name="Cinerata",
            contributor_verified=True,
            film_title="Harbor Line",
            film_year=2024,
            budget_tier=BudgetTier.LOW,
            credits=[credit],
        )
        item = SearchResultItem(
            scene_note_id=note.id,
            slug=note.slug,
            title=note.title,
            department=note.department,
            film_title=note.film_title,
            budget_tier=note.budget_tier,
            snippet="Single practical bulb on the second landing.",
            quote="Start with one motivated source.",
            start_ms=134_000,
            score=0.82,
        )
        resp = SearchResponse(query="night scene one lamp", results=[item], message=None)
        assert resp.results[0].start_ms == 134_000

    def test_film_input_allows_missing_year_for_tmdb_entries(self) -> None:
        film = FilmInput(title="Untitled Indie Short", year=None, tmdb_id=4242)
        assert film.year is None

    def test_credit_input_preserves_exact_job_title(self) -> None:
        credit = CreditInput(
            name="Roger Deakins",
            role=CreditRole.CINEMATOGRAPHER,
            job_title="Director of Photography",
        )
        assert credit.job_title == "Director of Photography"

    @pytest.mark.parametrize(
        ("source_type", "source_url", "source_text", "audio_storage_key"),
        [
            (SourceType.URL, None, None, None),
            (SourceType.TEXT, None, "   ", None),
            (SourceType.AUDIO, None, None, None),
        ],
    )
    def test_submission_request_requires_matching_source_payload(
        self,
        source_type: SourceType,
        source_url: str | None,
        source_text: str | None,
        audio_storage_key: str | None,
    ) -> None:
        with pytest.raises(ValidationError):
            SubmissionRequest(
                film=FilmInput(title="Harbor Line", year=2024),
                source_type=source_type,
                source_url=source_url,
                source_text=source_text,
                audio_storage_key=audio_storage_key,
            )

    def test_submission_request_rejects_invalid_contributor_kind(self) -> None:
        with pytest.raises(ValidationError):
            SubmissionRequest.model_validate(
                {
                    "film": {"title": "Harbor Line", "year": 2024},
                    "source_type": "text",
                    "source_text": "We bounced light off a sheet.",
                    "submitted_by_kind": "anonymous_bot",
                }
            )


class TestConfig:
    def test_settings_parse_cors_origins_list(self) -> None:
        settings = Settings(
            _env_file=None,
            cors_origins="http://localhost:3000, https://cinerata.example",
        )
        assert settings.cors_origins_list == [
            "http://localhost:3000",
            "https://cinerata.example",
        ]
