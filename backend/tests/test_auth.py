"""Tests for Supabase Auth JWT verification, profiles roles, and route auth guards."""

import time
from collections.abc import AsyncIterator
from typing import Any

import jwt
import pytest
from httpx import ASGITransport, AsyncClient
from langgraph.checkpoint.memory import MemorySaver
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.auth import AuthError, AuthNotConfiguredError, SupabaseJwtVerifier
from app.api.deps import AppServices, get_services
from app.db.models import Base, Profile
from app.db.repositories import create_scene_note, upsert_canonical_film
from app.db.session import get_db_session
from app.domain.enums import (
    BudgetTier,
    ContributorKind,
    Department,
    NoteStatus,
    SourceType,
    UserRole,
)
from app.domain.schemas import DraftNotePayload, FilmInput, QuoteItem
from app.main import create_app
from app.pipeline.graph import build_intake_graph
from app.pipeline.state import IntakeDeps

_TEST_JWT_SECRET = "test-supabase-jwt-secret-at-least-32-bytes-long"


def _make_token(
    *,
    sub: str = "user-123",
    email: str = "reader@example.com",
    secret: str = _TEST_JWT_SECRET,
    aud: str = "authenticated",
    exp_offset_s: int = 3600,
    user_metadata: dict[str, Any] | None = None,
) -> str:
    payload: dict[str, Any] = {
        "sub": sub,
        "email": email,
        "aud": aud,
        "exp": int(time.time()) + exp_offset_s,
    }
    if user_metadata is not None:
        payload["user_metadata"] = user_metadata
    return jwt.encode(payload, secret, algorithm="HS256")


class _StubLookup:
    async def search_films(self, query: str) -> list[dict[str, Any]]:
        return []

    async def search_people(self, query: str) -> list[dict[str, Any]]:
        return []

    async def get_film_credits(self, tmdb_id: int) -> list[dict[str, Any]]:
        return []


class _StubStorage:
    async def presign_put(self, key: str, content_type: str, expires_s: int = 600) -> str:
        return f"https://storage.example.test/put/{key}"

    def public_url(self, key: str) -> str:
        return f"https://storage.example.test/public/{key}"


class _StubTranscriber:
    async def transcribe(
        self,
        *,
        source_type: SourceType,
        source_url: str | None = None,
        source_text: str | None = None,
        audio_storage_key: str | None = None,
    ) -> str:
        return source_text or "We used one lamp."


class _StubDrafter:
    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
    ) -> DraftNotePayload:
        return DraftNotePayload(
            title="One lamp test",
            department=Department.LIGHTING,
            problem="Room looked flat.",
            failed_attempt="Overhead LED killed contrast.",
            fix="Used one lamp.",
            lesson="Motivated light works best.",
            quotes=[QuoteItem(quote="We used one lamp.", start_ms=1000, verified=False)],
        )


class _StubEmbedder:
    async def embed(self, text: str) -> list[float]:
        return [1.0, 0.0, 0.0]


@pytest.fixture
async def auth_env() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    transcriber = _StubTranscriber()
    drafter = _StubDrafter()
    checkpointer = MemorySaver()
    services = AppServices(
        tmdb_lookup=_StubLookup(),
        storage=_StubStorage(),
        transcriber=transcriber,
        drafter=drafter,
        embedder=_StubEmbedder(),
        reranker=None,
        checkpointer=checkpointer,
        intake_graph=build_intake_graph(
            IntakeDeps(transcriber=transcriber, drafter=drafter),
            checkpointer=checkpointer,
        ),
        jwt_verifier=SupabaseJwtVerifier(jwt_secret=_TEST_JWT_SECRET),
    )

    app = create_app()

    async def _override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db_session] = _override_db
    app.dependency_overrides[get_services] = lambda: services

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client, session_factory

    await engine.dispose()


class TestSupabaseJwtVerifier:
    def test_verifies_valid_hs256_token_and_ignores_user_metadata_role(self) -> None:
        verifier = SupabaseJwtVerifier(jwt_secret=_TEST_JWT_SECRET)
        token = _make_token(
            sub="u-42",
            email="sneaky@example.com",
            user_metadata={"role": "admin"},
        )
        user = verifier.verify_token(token)
        assert user.user_id == "u-42"
        assert user.email == "sneaky@example.com"
        assert not hasattr(user, "role")

    def test_rejects_expired_bad_secret_or_wrong_audience(self) -> None:
        verifier = SupabaseJwtVerifier(jwt_secret=_TEST_JWT_SECRET)
        with pytest.raises(AuthError, match="expired"):
            verifier.verify_token(_make_token(exp_offset_s=-60))
        with pytest.raises(AuthError):
            verifier.verify_token(_make_token(secret="wrong-secret-value-at-least-32-bytes"))
        with pytest.raises(AuthError):
            verifier.verify_token(_make_token(aud="wrong-aud"))

    def test_unconfigured_verifier_raises_not_configured(self) -> None:
        verifier = SupabaseJwtVerifier(jwt_secret="", supabase_url="")
        with pytest.raises(AuthNotConfiguredError, match="not configured"):
            verifier.verify_token(_make_token())


class TestRouteAuthGuards:
    async def test_public_read_and_search_routes_need_no_login(
        self, auth_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, _ = auth_env
        assert (await client.get("/health")).status_code == 200
        assert (await client.get("/api/notes")).status_code == 200
        assert (await client.get("/api/search", params={"q": "lamp"})).status_code == 200
        assert (await client.get("/api/lookup/films", params={"q": "harbor"})).status_code == 200

    async def test_submit_and_presign_require_valid_bearer_token(
        self, auth_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, _ = auth_env
        presign_body = {
            "filename": "still.png",
            "content_type": "image/png",
            "size_bytes": 1024,
            "purpose": "image",
        }
        assert (await client.post("/api/uploads/presign", json=presign_body)).status_code == 401

        reader_token = _make_token(sub="reader-1")
        ok = await client.post(
            "/api/uploads/presign",
            json=presign_body,
            headers={"Authorization": f"Bearer {reader_token}"},
        )
        assert ok.status_code == 200

    async def test_approve_and_verify_require_curator_profile_not_user_metadata(
        self, auth_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = auth_env
        async with factory() as session:
            film = await upsert_canonical_film(
                session, FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW)
            )
            note = await create_scene_note(
                session,
                film_id=film.id,
                draft=DraftNotePayload(
                    title="One lamp room",
                    department=Department.LIGHTING,
                    problem="Flat light.",
                    failed_attempt="Overhead LED.",
                    fix="One lamp.",
                    lesson="Motivated light.",
                ),
                raw_transcript="We used one lamp.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
                status=NoteStatus.IN_REVIEW,
                submitted_by_kind=ContributorKind.FILMMAKER,
                submitted_by_name="Priya Nair",
                contributor_verified=False,
            )
            session.add(Profile(user_id="reader-1", role=UserRole.READER.value))
            session.add(Profile(user_id="curator-1", role=UserRole.CURATOR.value))
            await session.commit()
            note_id = note.id

        approve_body = {
            "title": "One lamp room",
            "department": "lighting",
            "problem": "Flat light.",
            "failed_attempt": "Overhead LED.",
            "fix": "One lamp.",
            "lesson": "Motivated light.",
            "tags": [],
            "quotes": [],
        }

        # Unauthenticated -> 401
        assert (
            await client.post(f"/api/notes/id/{note_id}/approve", json=approve_body)
        ).status_code == 401

        # Reader pretending to be admin in user_metadata -> 403
        spoofed_token = _make_token(sub="reader-1", user_metadata={"role": "admin"})
        assert (
            await client.post(
                f"/api/notes/id/{note_id}/approve",
                json=approve_body,
                headers={"Authorization": f"Bearer {spoofed_token}"},
            )
        ).status_code == 403
        assert (
            await client.post(
                f"/api/notes/id/{note_id}/verify-contributor",
                headers={"Authorization": f"Bearer {spoofed_token}"},
            )
        ).status_code == 403

        # Real curator from Postgres profiles table -> 200
        curator_token = _make_token(sub="curator-1")
        verify_resp = await client.post(
            f"/api/notes/id/{note_id}/verify-contributor",
            headers={"Authorization": f"Bearer {curator_token}"},
        )
        assert verify_resp.status_code == 200
        assert verify_resp.json()["contributor_verified"] is True

        approve_resp = await client.post(
            f"/api/notes/id/{note_id}/approve",
            json=approve_body,
            headers={"Authorization": f"Bearer {curator_token}"},
        )
        assert approve_resp.status_code == 200
        assert approve_resp.json()["status"] == NoteStatus.PUBLISHED.value
        assert approve_resp.json()["contributor_verified"] is True

    async def test_me_and_draft_ownership_checks(
        self, auth_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = auth_env
        async with factory() as session:
            film = await upsert_canonical_film(
                session, FilmInput(title="Owner Film", year=2024, budget_tier=BudgetTier.LOW)
            )
            note = await create_scene_note(
                session,
                film_id=film.id,
                draft=DraftNotePayload(
                    title="Private draft",
                    department=Department.SOUND,
                    problem="Echo.",
                    failed_attempt="Gain down.",
                    fix="Blankets.",
                    lesson="Treat room.",
                ),
                raw_transcript="Secret unreviewed transcript.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
                status=NoteStatus.IN_REVIEW,
                created_by_user_id="owner-1",
            )
            session.add(Profile(user_id="curator-1", role=UserRole.CURATOR.value))
            await session.commit()
            note_id = note.id

        assert (await client.get("/api/me")).status_code == 401

        owner_token = _make_token(sub="owner-1", email="owner@example.com")
        other_token = _make_token(sub="stranger-2", email="other@example.com")
        curator_token = _make_token(sub="curator-1", email="cur@example.com")

        me_owner = await client.get("/api/me", headers={"Authorization": f"Bearer {owner_token}"})
        assert me_owner.status_code == 200
        assert me_owner.json()["user_id"] == "owner-1"
        assert me_owner.json()["role"] == "reader"

        me_cur = await client.get("/api/me", headers={"Authorization": f"Bearer {curator_token}"})
        assert me_cur.status_code == 200
        assert me_cur.json()["role"] == "curator"

        # Another reader cannot inspect someone else's draft -> 403
        assert (
            await client.get(
                f"/api/notes/id/{note_id}/draft",
                headers={"Authorization": f"Bearer {other_token}"},
            )
        ).status_code == 403

        # Owner and curator can both inspect the draft -> 200
        assert (
            await client.get(
                f"/api/notes/id/{note_id}/draft",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
        ).status_code == 200
        assert (
            await client.get(
                f"/api/notes/id/{note_id}/draft",
                headers={"Authorization": f"Bearer {curator_token}"},
            )
        ).status_code == 200
