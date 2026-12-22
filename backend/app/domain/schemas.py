"""Pydantic request, draft, and response schemas shared across API and pipeline."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from app.domain.enums import (
    BudgetTier,
    CreditRole,
    Department,
    MediaKind,
    NoteStatus,
    SourceType,
)


def _strip_non_empty(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("This field cannot be empty.")
    return cleaned


NonEmptyText = Annotated[str, AfterValidator(_strip_non_empty)]


class QuoteItem(BaseModel):
    """A timestamped quote tied to the original source transcript or audio."""

    quote: NonEmptyText
    start_ms: int = Field(ge=0)
    end_ms: int | None = Field(default=None, ge=0)
    verified: bool = False

    @model_validator(mode="after")
    def _validate_range(self) -> "QuoteItem":
        if self.end_ms is not None and self.end_ms < self.start_ms:
            raise ValueError("end_ms must be greater than or equal to start_ms.")
        return self


class MediaItem(BaseModel):
    """Uploaded still, sketch, BTS photo, or short clip attached to a Scene Note."""

    storage_key: NonEmptyText
    kind: MediaKind
    caption: str = ""
    start_ms: int | None = Field(default=None, ge=0)


class CreditInput(BaseModel):
    """A crew or cast credit linked to a Film (TMDB-backed or unlisted)."""

    name: NonEmptyText
    role: CreditRole
    tmdb_person_id: int | None = Field(default=None, ge=1)
    character_name: str | None = None
    profile_url: str | None = None


class FilmInput(BaseModel):
    """Canonical Film reference (TMDB-backed or unlisted indie entry)."""

    title: NonEmptyText
    year: int = Field(ge=1888, le=2100)
    tmdb_id: int | None = Field(default=None, ge=1)
    poster_url: str | None = None
    film_url: str | None = None
    source_embed_url: str | None = None
    budget_tier: BudgetTier = BudgetTier.LOW


class DraftNotePayload(BaseModel):
    """Structured 4-part Scene Note draft produced before human approval."""

    title: NonEmptyText
    department: Department
    problem: NonEmptyText
    failed_attempt: NonEmptyText
    fix: NonEmptyText
    lesson: NonEmptyText
    tags: list[str] = Field(default_factory=list)
    quotes: list[QuoteItem] = Field(default_factory=list)


class SubmissionRequest(BaseModel):
    """Payload to start a new Scene Note intake run."""

    film: FilmInput
    credits: list[CreditInput] = Field(default_factory=list)
    source_type: SourceType
    source_url: str | None = None
    source_text: str | None = None
    audio_storage_key: str | None = None
    media: list[MediaItem] = Field(default_factory=list)


class NoteDetailOut(BaseModel):
    """Full Scene Note payload returned to the reader and review views."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    slug: str
    title: str
    department: Department
    problem: str
    failed_attempt: str
    fix: str
    lesson: str
    tags: list[str]
    quotes: list[QuoteItem]
    media: list[MediaItem]
    source_type: SourceType
    source_url: str | None = None
    status: NoteStatus
    film_title: str
    film_year: int
    budget_tier: BudgetTier
    credits: list[CreditInput]
    published_at: datetime | None = None
    created_at: datetime | None = None


class SearchResultItem(BaseModel):
    """Single Scene Note match returned by hybrid problem search."""

    scene_note_id: str
    slug: str
    title: str
    department: Department
    film_title: str
    budget_tier: BudgetTier
    snippet: str
    quote: str | None = None
    start_ms: int | None = None
    score: float


class SearchResponse(BaseModel):
    """Response wrapper for hybrid problem search with honest empty state."""

    query: str
    results: list[SearchResultItem]
    message: str | None = None
