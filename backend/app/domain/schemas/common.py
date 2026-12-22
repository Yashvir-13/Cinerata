"""Shared Pydantic field helpers."""

from typing import Annotated

from pydantic import AfterValidator


def _strip_non_empty(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("This field cannot be empty.")
    return cleaned


NonEmptyText = Annotated[str, AfterValidator(_strip_non_empty)]
