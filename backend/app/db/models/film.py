"""Canonical Film ORM model."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.db.models.base import Base, new_uuid, utc_now
from app.domain.enums.budget_tier import BudgetTier

# Store allowed values as text + CHECK rule (easier to evolve in migrations than Postgres ENUMs).
_BUDGET_VALUES = ", ".join(f"'{item.value}'" for item in BudgetTier)


class Film(Base):
    """A canonical film entry (TMDB-backed or normalized unlisted indie film)."""

    __tablename__ = "films"
    __table_args__ = (
        CheckConstraint(f"budget_tier IN ({_BUDGET_VALUES})", name="budget_tier_valid"),
        Index("ix_films_normalized_title_year", "normalized_title", "year"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    # External TMDB film ID (unique when present). Null means an unlisted indie film.
    tmdb_id: Mapped[int | None] = mapped_column(Integer, unique=True, nullable=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    # Lowercased, punctuation-stripped title used to catch duplicate unlisted films.
    normalized_title: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    # Nullable because TMDB sometimes returns titles with no release_date.
    year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    poster_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    backdrop_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Optional hand-curated hex accents inspired by the film's grade (never pixel-scraped).
    accent_light: Mapped[str | None] = mapped_column(Text, nullable=True)
    accent_dark: Mapped[str | None] = mapped_column(Text, nullable=True)
    film_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_embed_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    budget_tier: Mapped[str] = mapped_column(Text, nullable=False, default=BudgetTier.LOW.value)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    # String class names avoid circular imports; SQLAlchemy resolves them at runtime.
    credits: Mapped[list["FilmCredit"]] = relationship(  # type: ignore[name-defined]  # noqa: F821
        back_populates="film",
        cascade="all, delete-orphan",
    )
    scene_notes: Mapped[list["SceneNote"]] = relationship(  # type: ignore[name-defined]  # noqa: F821
        back_populates="film",
        cascade="all, delete-orphan",
    )
