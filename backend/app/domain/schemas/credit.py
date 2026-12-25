"""Crew and cast credit schema."""

from pydantic import BaseModel, Field

from app.domain.enums.credit_role import CreditRole
from app.domain.schemas.common import NonEmptyText


class CreditInput(BaseModel):
    """A crew or cast credit linked to a Film (TMDB-backed or unlisted)."""

    name: NonEmptyText
    # Grouping bucket for filters (e.g. "cinematographer", "lighting").
    role: CreditRole
    # Exact credit shown on screen (e.g. "Director of Photography", "Gaffer", "Foley Artist").
    job_title: str | None = None
    tmdb_person_id: int | None = Field(default=None, ge=1)
    person_id: str | None = None
    character_name: str | None = None
    profile_url: str | None = None
