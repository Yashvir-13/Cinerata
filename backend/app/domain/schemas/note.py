"""Scene Note draft, submission, and reader response schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.common import NonEmptyText
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.film import FilmInput
from app.domain.schemas.media import MediaItem
from app.domain.schemas.quote import QuoteItem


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
    submitted_by_kind: ContributorKind = ContributorKind.COMMUNITY
    submitted_by_name: str | None = None

    @model_validator(mode="after")
    def _validate_matching_source(self) -> "SubmissionRequest":
        # Catch missing inputs right at the API boundary before starting any workflow run.
        if self.source_type == SourceType.URL and not (self.source_url and self.source_url.strip()):
            raise ValueError("A source link is required when source_type is 'url'.")
        if self.source_type == SourceType.TEXT and not (
            self.source_text and self.source_text.strip()
        ):
            raise ValueError("Transcript text is required when source_type is 'text'.")
        if self.source_type == SourceType.AUDIO and not (
            self.audio_storage_key and self.audio_storage_key.strip()
        ):
            raise ValueError("An uploaded audio file is required when source_type is 'audio'.")
        return self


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
    submitted_by_kind: ContributorKind = ContributorKind.COMMUNITY
    submitted_by_name: str | None = None
    # True only when a curator confirms a filmmaker identity claim or publishes an editorial.
    contributor_verified: bool = False
    film_title: str
    film_year: int | None = None
    budget_tier: BudgetTier
    source_embed_url: str | None = None
    poster_url: str | None = None
    credits: list[CreditInput]
    published_at: datetime | None = None
    created_at: datetime | None = None
