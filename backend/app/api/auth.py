"""Supabase Auth JWT verification and Postgres-backed role dependencies."""

from dataclasses import dataclass
from typing import Any

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AppServices, get_services
from app.db.models import Profile
from app.db.session import get_db_session
from app.domain.enums.user_role import UserRole

_CURATOR_ROLES = frozenset({UserRole.CURATOR.value, UserRole.ADMIN.value})


class AuthError(RuntimeError):
    """Raised when a bearer token is missing, expired, or invalid."""


class AuthNotConfiguredError(AuthError):
    """Raised when neither SUPABASE_JWT_SECRET nor SUPABASE_URL is configured."""


@dataclass(frozen=True)
class AuthUser:
    """Authenticated caller identity extracted from a verified Supabase JWT.

    Intentionally has NO `role` field from the JWT so nobody can sneak permissions
    through user-editable `user_metadata` claims.
    """

    user_id: str
    email: str | None = None


class SupabaseJwtVerifier:
    """Verifies Supabase JWTs via HS256 secret (legacy) or JWKS (ES256/RS256)."""

    def __init__(self, *, jwt_secret: str = "", supabase_url: str = "") -> None:
        self._jwt_secret = jwt_secret.strip()
        base_url = supabase_url.strip().rstrip("/")
        self._jwks_client = (
            jwt.PyJWKClient(f"{base_url}/auth/v1/.well-known/jwks.json")
            if base_url
            else None
        )

    def verify_token(self, token: str) -> AuthUser:
        clean = token.strip()
        if not clean:
            raise AuthError("Sign-in token is missing.")
        if not self._jwt_secret and self._jwks_client is None:
            raise AuthNotConfiguredError("Supabase Auth is not configured.")

        try:
            if self._jwt_secret:
                claims: dict[str, Any] = jwt.decode(
                    clean,
                    self._jwt_secret,
                    algorithms=["HS256"],
                    audience="authenticated",
                )
            else:
                assert self._jwks_client is not None
                signing_key = self._jwks_client.get_signing_key_from_jwt(clean)
                claims = jwt.decode(
                    clean,
                    signing_key.key,
                    algorithms=["ES256", "RS256"],
                    audience="authenticated",
                )
        except jwt.ExpiredSignatureError as exc:
            raise AuthError("Sign-in session expired. Please sign in again.") from exc
        except jwt.InvalidTokenError as exc:
            raise AuthError("Could not verify your sign-in session.") from exc

        sub = claims.get("sub")
        if not isinstance(sub, str) or not sub.strip():
            raise AuthError("Sign-in token is missing user ID.")
        raw_email = claims.get("email")
        email = raw_email if isinstance(raw_email, str) else None
        return AuthUser(user_id=sub.strip(), email=email)


def _extract_bearer(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )
    return token.strip()


async def get_current_user(
    authorization: str | None = Header(default=None),
    services: AppServices = Depends(get_services),  # noqa: B008
) -> AuthUser:
    """Require a valid Supabase Auth JWT on protected endpoints."""
    token = _extract_bearer(authorization)
    try:
        user: AuthUser = services.jwt_verifier.verify_token(token)
        return user
    except AuthNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except AuthError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


async def get_optional_user(
    authorization: str | None = Header(default=None),
    services: AppServices = Depends(get_services),  # noqa: B008
) -> AuthUser | None:
    """Return AuthUser when a valid bearer token is supplied, otherwise None."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    try:
        user: AuthUser = services.jwt_verifier.verify_token(token.strip())
        return user
    except AuthError:
        return None


async def require_curator(
    user: AuthUser = Depends(get_current_user),  # noqa: B008
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> AuthUser:
    """Allow only curator/admin accounts stored in Postgres `profiles`."""
    # Look up role in Postgres (least privilege: missing row defaults to reader).
    # Never trust JWT `user_metadata` because users can edit it themselves.
    profile = await session.get(Profile, user.user_id)
    if profile is None or profile.role not in _CURATOR_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Curator permission is required for this action.",
        )
    return user
