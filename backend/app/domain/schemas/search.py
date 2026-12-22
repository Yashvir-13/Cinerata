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
