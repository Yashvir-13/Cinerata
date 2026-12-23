"""Department taxonomy enum for Scene Notes."""

from enum import StrEnum


# Backend accepts all major filmmaking departments so notes are never forced into the wrong bucket.
# The Browse UI only shows filter tabs for departments that actually have published notes.
class Department(StrEnum):
    DIRECTING = "directing"
    WRITING = "writing"
    PRODUCTION = "production"
    CAMERA = "camera"
    LIGHTING = "lighting"
    PRODUCTION_DESIGN = "production_design"
    COSTUME = "costume"
    EDITING = "editing"
    COLOR = "color"
    SOUND = "sound"
    MUSIC = "music"
    VFX = "vfx"
    BUDGET = "budget"
