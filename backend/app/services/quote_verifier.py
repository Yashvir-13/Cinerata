"""Deterministic quote verification against the original source transcript."""

import re

from app.domain.schemas.quote import QuoteItem

# Map curly/smart apostrophes and quotes to plain ASCII so harmless typography
# differences between transcripts and model output never cause false mismatches.
_SMART_APOSTROPHES = re.compile(r"['’‘`]")
_NON_WORD = re.compile(r"[^\w\s]")


def normalize_for_quote_match(text: str) -> str:
    """Lowercase and strip punctuation/extra spaces while keeping word boundaries intact."""
    lowered = text.lower()
    no_apostrophes = _SMART_APOSTROPHES.sub("", lowered)
    spaced = _NON_WORD.sub(" ", no_apostrophes)
    return " ".join(spaced.split())


def verify_quotes(
    quotes: list[QuoteItem],
    raw_transcript: str,
) -> tuple[list[QuoteItem], list[str]]:
    """Verify every quote against raw_transcript using deterministic Python checks.

    Returns new QuoteItem copies (never mutates inputs) plus a list of quote texts
    that could not be matched so the workflow can retry once or flag them for review.
    """
    norm_transcript = normalize_for_quote_match(raw_transcript)
    # Pad both sides with single spaces so short quotes like "at" cannot match inside "cat".
    padded_transcript = f" {norm_transcript} " if norm_transcript else ""

    checked: list[QuoteItem] = []
    mismatched: list[str] = []

    for item in quotes:
        norm_quote = normalize_for_quote_match(item.quote)
        matched = bool(norm_quote and padded_transcript and f" {norm_quote} " in padded_transcript)
        checked.append(item.model_copy(update={"verified": matched}))
        if not matched:
            mismatched.append(item.quote)

    return checked, mismatched
