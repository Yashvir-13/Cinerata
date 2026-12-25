"""Quote schema tied to source transcript or audio timestamps."""

from pydantic import BaseModel, Field, model_validator

from app.domain.schemas.common import NonEmptyText


class QuoteItem(BaseModel):
    """A timestamped quote tied to the original source transcript or audio."""

    quote: NonEmptyText
    start_ms: int = Field(ge=0)
    end_ms: int | None = Field(default=None, ge=0)
    verified: bool = False
    # Optional speaker attribution so quotes read like real journalism, not floating text.
    speaker: str | None = None
    speaker_role: str | None = None
    source_name: str | None = None

    @model_validator(mode="after")
    def _validate_range(self) -> "QuoteItem":
        if self.end_ms is not None and self.end_ms < self.start_ms:
            raise ValueError("end_ms must be greater than or equal to start_ms.")
        return self
