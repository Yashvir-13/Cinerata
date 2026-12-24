"""Pure evaluation metric helpers for quote verification and hybrid problem search."""

from collections.abc import Sequence


def recall_at_k(expected_ids: Sequence[str], returned_ids: Sequence[str], k: int = 3) -> float:
    """Fraction of expected IDs present within the top-k returned results."""
    if not expected_ids:
        return 1.0
    if k <= 0:
        return 0.0
    top_k = set(returned_ids[:k])
    hits = sum(1 for item_id in expected_ids if item_id in top_k)
    return hits / len(expected_ids)


def mean_reciprocal_rank(runs: Sequence[tuple[Sequence[str], Sequence[str]]]) -> float:
    """Average of 1/rank for the first expected hit across queries."""
    if not runs:
        return 0.0
    total = 0.0
    for expected_ids, returned_ids in runs:
        expected = set(expected_ids)
        for rank, item_id in enumerate(returned_ids, start=1):
            if item_id in expected:
                total += 1.0 / rank
                break
    return total / len(runs)


def refusal_accuracy(cases: Sequence[tuple[bool, bool]]) -> float:
    """Fraction of (should_refuse, did_refuse) pairs answered accurately."""
    if not cases:
        return 0.0
    correct = sum(1 for should_refuse, did_refuse in cases if should_refuse == did_refuse)
    return correct / len(cases)


def quote_verification_rate(verified_flags: Sequence[bool]) -> float:
    """Fraction of checked quotes verified verbatim (or normalized match) against source."""
    if not verified_flags:
        return 0.0
    verified = sum(1 for flag in verified_flags if flag)
    return verified / len(verified_flags)
