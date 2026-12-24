"""Contributor provenance enum for Scene Note submissions."""

from enum import StrEnum


class ContributorKind(StrEnum):
    # First-hand note from a filmmaker or crew member (verified only after curator check).
    FILMMAKER = "filmmaker"
    # Submitted by a reader, student, or fan referencing a real public source.
    COMMUNITY = "community"
    # Curated or written by the Cinerata team from public interviews or open films.
    EDITORIAL = "editorial"
