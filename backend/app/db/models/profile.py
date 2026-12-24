"""User Profile ORM model holding server-controlled roles and verified filmmaker link."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import Uuid

from app.db.models.base import Base, utc_now
from app.domain.enums.user_role import UserRole

_ROLE_VALUES = ", ".join(f"'{item.value}'" for item in UserRole)


class Profile(Base):
    """Stores authorization roles separately from editable Supabase user_metadata."""

    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint(f"role IN ({_ROLE_VALUES})", name="profile_role_valid"),
    )

    # Matches Supabase auth.users.id (`sub` claim in JWT).
    user_id: Mapped[str] = mapped_column(Text, primary_key=True)
    role: Mapped[str] = mapped_column(Text, nullable=False, default=UserRole.READER.value)
    display_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Linked only after a curator verifies this user truly matches the canonical Person row.
    verified_person_id: Mapped[str | None] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("people.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
