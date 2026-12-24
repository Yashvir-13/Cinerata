"""Hybrid filmmaking problem search route."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AppServices, get_services
from app.db.session import get_db_session
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.department import Department
from app.domain.schemas.search import SearchResponse
from app.services.search import hybrid_search

router = APIRouter(prefix="/api", tags=["search"])


@router.get("/search", response_model=SearchResponse)
async def search_scene_notes(
    q: str = Query(default="", max_length=300),
    department: Department | None = Query(default=None),  # noqa: B008
    budget_tier: BudgetTier | None = Query(default=None),  # noqa: B008
    limit: int = Query(default=10, ge=1, le=50),
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> SearchResponse:
    """Run hybrid keyword + vector search with honest empty refusal."""
    return await hybrid_search(
        session,
        services.embedder,
        q,
        reranker=services.reranker,
        department=department,
        budget_tier=budget_tier,
        limit=limit,
    )
