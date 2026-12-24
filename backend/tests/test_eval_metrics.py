"""Unit tests for offline evaluation metrics in evals/metrics.py."""

import sys
from pathlib import Path

import pytest

# Add repo root so `evals` imports cleanly when pytest runs inside backend/.
_REPO_ROOT = str(Path(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from evals.metrics import (  # noqa: E402
    mean_reciprocal_rank,
    quote_verification_rate,
    recall_at_k,
    refusal_accuracy,
)


class TestEvalMetrics:
    def test_recall_at_k(self) -> None:
        assert recall_at_k(["a", "b"], ["x", "a", "y", "b"], k=3) == pytest.approx(0.5)
        assert recall_at_k(["a", "b"], ["b", "a", "c"], k=3) == pytest.approx(1.0)
        assert recall_at_k(["a"], ["x", "y", "z"], k=3) == pytest.approx(0.0)
        assert recall_at_k([], ["x"], k=3) == pytest.approx(1.0)

    def test_mean_reciprocal_rank(self) -> None:
        runs = [
            (["a"], ["a", "b", "c"]),  # 1/1 = 1.0
            (["b"], ["x", "b", "y"]),  # 1/2 = 0.5
            (["z"], ["x", "y", "w"]),  # miss = 0.0
        ]
        assert mean_reciprocal_rank(runs) == pytest.approx(0.5)
        assert mean_reciprocal_rank([]) == pytest.approx(0.0)

    def test_refusal_accuracy(self) -> None:
        cases = [
            (True, True),
            (True, False),
            (False, False),
            (False, False),
        ]
        assert refusal_accuracy(cases) == pytest.approx(0.75)
        assert refusal_accuracy([]) == pytest.approx(0.0)

    def test_quote_verification_rate(self) -> None:
        assert quote_verification_rate([True, True, False, True]) == pytest.approx(0.75)
        assert quote_verification_rate([]) == pytest.approx(0.0)
