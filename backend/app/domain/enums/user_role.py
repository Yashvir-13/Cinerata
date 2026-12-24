"""User authorization role enum stored in Postgres profiles (never user_metadata)."""

from enum import StrEnum


class UserRole(StrEnum):
    READER = "reader"
    CURATOR = "curator"
    ADMIN = "admin"
