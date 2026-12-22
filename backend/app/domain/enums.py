"""Shared domain enums matching the database schema and REST API contract."""

from enum import StrEnum


class Department(StrEnum):
    DIRECTING = "directing"
    EDITING = "editing"
    SOUND = "sound"
    LIGHTING = "lighting"
    CAMERA = "camera"
    BUDGET = "budget"


class BudgetTier(StrEnum):
    NO_BUDGET = "no_budget"
    LOW = "low"
    INDIE = "indie"
    STUDIO = "studio"


class CreditRole(StrEnum):
    DIRECTOR = "director"
    EDITOR = "editor"
    CINEMATOGRAPHER = "cinematographer"
    SOUND = "sound"
    CAST = "cast"
    OTHER = "other"


class SourceType(StrEnum):
    URL = "url"
    AUDIO = "audio"
    TEXT = "text"


class MediaKind(StrEnum):
    BEFORE = "before"
    AFTER = "after"
    BTS = "bts"
    CLIP = "clip"


class NoteStatus(StrEnum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    PUBLISHED = "published"


class ChunkKind(StrEnum):
    PROBLEM = "problem"
    FAILED_ATTEMPT = "failed_attempt"
    FIX = "fix"
    LESSON = "lesson"
    QUOTE = "quote"
