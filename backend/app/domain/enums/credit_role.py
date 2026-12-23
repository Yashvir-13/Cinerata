"""Crew and cast credit role buckets used for grouping and filtering."""

from enum import StrEnum


# Broad role buckets for clean filtering; the exact real-world credit (e.g.
# "Director of Photography", "Foley Artist", "Gaffer") is saved in `job_title`.
class CreditRole(StrEnum):
    DIRECTOR = "director"
    WRITER = "writer"
    PRODUCER = "producer"
    CINEMATOGRAPHER = "cinematographer"
    LIGHTING = "lighting"
    CAMERA = "camera"
    EDITOR = "editor"
    COLORIST = "colorist"
    SOUND = "sound"
    COMPOSER = "composer"
    PRODUCTION_DESIGN = "production_design"
    COSTUME = "costume"
    VFX = "vfx"
    CAST = "cast"
    OTHER = "other"
