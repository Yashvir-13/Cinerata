"""Workflow status enum for Scene Notes."""

from enum import StrEnum


class NoteStatus(StrEnum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    PUBLISHED = "published"
