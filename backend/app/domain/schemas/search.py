"""Hybrid problem search response schemas."""

from pydantic import BaseModel

from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.department import Department


class SearchResultItem(BaseModel):
    """Single Scene Note match returned by hybrid problem search."""

    scene_note_id: str
    slug: str
    title: str
    department: Department
    film_title: str
    film_year: int | None = None
    budget_tier: BudgetTier
    snippet: str
    quote: str | None = None
    start_ms: int | None = None
    score: float
    cover_url: str | None = None
    poster_url: str | None = None
    cover_is_poster: bool = False


class SearchResponse(BaseModel):
    """Response wrapper for hybrid problem search with honest empty state."""

    query: str
    results: list[SearchResultItem]
    message: str | None = None
