"""FilmCredit junction table linking canonical Films and People."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.db.models.base import Base, new_uuid, utc_now
from app.domain.enums.credit_role import CreditRole

# Junction table for the many-to-many link between films and people.
# CHECK constraint validates role values using plain text instead of a rigid Postgres ENUM.
_ROLE_VALUES = ", ".join(f"'{item.value}'" for item in CreditRole)


class FilmCredit(Base):
    """Many-to-many credit linking a canonical Film and a canonical Person."""

    __tablename__ = "film_credits"
    __table_args__ = (
        CheckConstraint(f"role IN ({_ROLE_VALUES})", name="role_valid"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    # Postgres does not auto-index foreign keys, so we set index=True for fast joins and deletes.
    film_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("films.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    person_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("people.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # Grouping bucket for filters (e.g. "lighting", "cinematographer").
    role: Mapped[str] = mapped_column(Text, nullable=False)
    # Exact credit shown on screen (e.g. "Gaffer", "Director of Photography").
    job_title: Mapped[str | None] = mapped_column(Text, nullable=True)
    character_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    film: Mapped["Film"] = relationship(back_populates="credits")  # type: ignore[name-defined]  # noqa: F821
    person: Mapped["Person"] = relationship(back_populates="credits")  # type: ignore[name-defined]  # noqa: F821
