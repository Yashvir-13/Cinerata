"""Department taxonomy enum for Scene Notes."""

from enum import StrEnum


class Department(StrEnum):
    DIRECTING = "directing"
    EDITING = "editing"
    SOUND = "sound"
    LIGHTING = "lighting"
    CAMERA = "camera"
    BUDGET = "budget"
