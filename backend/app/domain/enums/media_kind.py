"""Uploaded media role enum for Scene Notes."""

from enum import StrEnum


class MediaKind(StrEnum):
    BEFORE = "before"
    AFTER = "after"
    BTS = "bts"
    CLIP = "clip"
