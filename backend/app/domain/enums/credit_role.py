"""Crew and cast credit role enum."""

from enum import StrEnum


class CreditRole(StrEnum):
    DIRECTOR = "director"
    EDITOR = "editor"
    CINEMATOGRAPHER = "cinematographer"
    SOUND = "sound"
    CAST = "cast"
    OTHER = "other"
