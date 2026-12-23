"""Canonical Person ORM model (crew and cast)."""

from datetime import datetime

from sqlalchemy import DateTime, Integer, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.db.models.base import Base, new_uuid, utc_now


class Person(Base):
    """A canonical filmmaker, crew member, or cast member."""

    __tablename__ = "people"

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    # Unique TMDB person ID prevents "C. Nolan" vs "Christopher Nolan" duplicates.
    tmdb_person_id: Mapped[int | None] = mapped_column(Integer, unique=True, nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    # Lowercased, punctuation-stripped name used to deduplicate unlisted indie crew/cast.
    normalized_name: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    profile_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )

    # String class name avoids circular imports; SQLAlchemy links both sides at runtime.
    credits: Mapped[list["FilmCredit"]] = relationship(  # type: ignore[name-defined]  # noqa: F821
        back_populates="person",
        cascade="all, delete-orphan",
    )
