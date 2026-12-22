"""Search index chunk kind enum."""

from enum import StrEnum


class ChunkKind(StrEnum):
    PROBLEM = "problem"
    FAILED_ATTEMPT = "failed_attempt"
    FIX = "fix"
    LESSON = "lesson"
    QUOTE = "quote"
