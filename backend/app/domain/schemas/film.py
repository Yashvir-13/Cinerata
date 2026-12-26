"""Film input schema for canonical TMDB or unlisted indie entries."""

from typing import Annotated

from pydantic import BaseModel, Field

from app.domain.enums.budget_tier import BudgetTier
from app.domain.schemas.common import NonEmptyText

HexColor = Annotated[str, Field(pattern=r"^#[0-9A-Fa-f]{6}$")]


class FilmInput(BaseModel):
    """Canonical Film reference (TMDB-backed or unlisted indie entry)."""

    title: NonEmptyText
    # Nullable because TMDB occasionally returns upcoming or indie films without a release_date.
    year: int | None = Field(default=None, ge=1888, le=2100)
    tmdb_id: int | None = Field(default=None, ge=1)
    poster_url: str | None = None
    backdrop_url: str | None = None
    accent_light: HexColor | None = None
    accent_dark: HexColor | None = None
    film_url: str | None = None
    source_embed_url: str | None = None
    budget_tier: BudgetTier = BudgetTier.LOW
