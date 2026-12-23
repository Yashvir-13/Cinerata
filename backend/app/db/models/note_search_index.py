"""NoteSearchIndex ORM model for derived keyword + vector chunks."""

from sqlalchemy import CheckConstraint, ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import Uuid

from app.db.models.base import Base, EmbeddingType, TSVectorType, new_uuid
from app.domain.enums.chunk_kind import ChunkKind

# Plain text + CHECK keeps chunk kinds easy to update without altering a Postgres ENUM type.
_CHUNK_VALUES = ", ".join(f"'{item.value}'" for item in ChunkKind)


class NoteSearchIndex(Base):
    """Derived search projection rebuilt atomically when a Scene Note is published."""

    __tablename__ = "note_search_index"
    __table_args__ = (
        CheckConstraint(f"chunk_kind IN ({_CHUNK_VALUES})", name="chunk_kind_valid"),
    )

    id: Mapped[str] = mapped_column(Uuid(as_uuid=False), primary_key=True, default=new_uuid)
    scene_note_id: Mapped[str] = mapped_column(
        Uuid(as_uuid=False),
        ForeignKey("scene_notes.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    chunk_kind: Mapped[str] = mapped_column(Text, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # Optional source timestamp (ms) so search hits jump straight to the matching clip moment.
    start_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Full-text keyword vector (`tsvector` on Postgres) and 768-float embedding (`pgvector`).
    tsv: Mapped[str | None] = mapped_column(TSVectorType, nullable=True)
    embedding: Mapped[list[float] | None] = mapped_column(EmbeddingType, nullable=True)

    scene_note: Mapped["SceneNote"] = relationship(  # type: ignore[name-defined]  # noqa: F821
        back_populates="search_chunks"
    )
