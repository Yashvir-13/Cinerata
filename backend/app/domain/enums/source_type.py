"""Source input type enum for Scene Note submissions."""

from enum import StrEnum


class SourceType(StrEnum):
    URL = "url"
    AUDIO = "audio"
    TEXT = "text"
