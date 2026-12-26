"""Hybrid filmmaking problem search route."""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AppServices, get_services
from app.api.rate_limit import make_rate_limit_dependency
from app.db.session import get_db_session
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.department import Department
from app.domain.schemas.search import SearchResponse
from app.services.search import hybrid_search

router = APIRouter(prefix="/api", tags=["search"])
_search_rate_limit = make_rate_limit_dependency(name="search", max_requests=30, window_seconds=60.0)


@router.get("/search", response_model=SearchResponse)
async def search_scene_notes(
    response: Response,
    q: str = Query(default="", max_length=300),
    department: Department | None = Query(default=None),  # noqa: B008
    budget_tier: BudgetTier | None = Query(default=None),  # noqa: B008
    limit: int = Query(default=10, ge=1, le=50),
    _rl: None = Depends(_search_rate_limit),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
    services: AppServices = Depends(get_services),  # noqa: B008
) -> SearchResponse:
    """Run hybrid keyword + vector search with honest empty refusal."""
    response.headers["Cache-Control"] = "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    return await hybrid_search(
        session,
        services.embedder,
        q,
        reranker=services.reranker,
        storage=services.storage,
        department=department,
        budget_tier=budget_tier,
        limit=limit,
    )
