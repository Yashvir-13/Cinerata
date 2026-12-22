"""Media attachment schema for Scene Notes."""

from pydantic import BaseModel, Field

from app.domain.enums.media_kind import MediaKind
from app.domain.schemas.common import NonEmptyText


class MediaItem(BaseModel):
    """Uploaded still, sketch, BTS photo, or short clip attached to a Scene Note."""

    storage_key: NonEmptyText
    kind: MediaKind
    caption: str = ""
    start_ms: int | None = Field(default=None, ge=0)
