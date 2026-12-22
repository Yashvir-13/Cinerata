"""Crew and cast credit schema."""

from pydantic import BaseModel, Field

from app.domain.enums.credit_role import CreditRole
from app.domain.schemas.common import NonEmptyText


class CreditInput(BaseModel):
    """A crew or cast credit linked to a Film (TMDB-backed or unlisted)."""

    name: NonEmptyText
    role: CreditRole
    tmdb_person_id: int | None = Field(default=None, ge=1)
    character_name: str | None = None
    profile_url: str | None = None
