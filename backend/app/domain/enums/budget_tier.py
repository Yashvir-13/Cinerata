"""Production budget tier enum."""

from enum import StrEnum


class BudgetTier(StrEnum):
    NO_BUDGET = "no_budget"
    LOW = "low"
    INDIE = "indie"
    STUDIO = "studio"
