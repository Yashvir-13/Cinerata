"""Tests for Phase 2 corrections, bookmarks, study progress, and private daily analytics."""

import time
from collections.abc import AsyncIterator

import jwt
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.auth import SupabaseJwtVerifier
from app.api.deps import AppServices, get_services
from app.db.models import Base, Profile
from app.db.repositories import create_scene_note, publish_scene_note, upsert_canonical_film
from app.db.session import get_db_session
from app.domain.enums import BudgetTier, Department, SourceType, UserRole
from app.domain.schemas import DraftNotePayload, FilmInput
from app.main import create_app

_SECRET = "phase2-test-jwt-secret-key-at-least-32-bytes"


def _auth(sub: str) -> dict[str, str]:
    tok = jwt.encode(
        {"sub": sub, "aud": "authenticated", "exp": int(time.time()) + 3600},
        _SECRET,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {tok}"}


async def test_corrections_bookmarks_studied_and_private_analytics() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async with factory() as session:
        session.add(Profile(user_id="curator-1", role=UserRole.CURATOR.value))
        session.add(Profile(user_id="reader-1", role=UserRole.READER.value))
        film = await upsert_canonical_film(
            session, FilmInput(title="Harbor Light", year=2024, budget_tier=BudgetTier.LOW)
        )
        draft = DraftNotePayload(
            title="One lamp harbor interior",
            department=Department.LIGHTING,
            problem="Overhead bulbs flattened contrast.",
            fix="Switched to one practical tungsten lamp.",
        )
        note = await create_scene_note(
            session,
            film_id=film.id,
            draft=draft,
            raw_transcript="Switched to one practical tungsten lamp.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
            created_by_user_id="reader-1",
        )
        published = await publish_scene_note(
            session, note_id=note.id, approved_payload=draft, chunks=[]
        )
        note_id = published.id
        slug = published.slug
        await session.commit()

    services = AppServices(
        tmdb_lookup=None,  # type: ignore[arg-type]
        storage=None,  # type: ignore[arg-type]
        transcriber=None,  # type: ignore[arg-type]
        drafter=None,  # type: ignore[arg-type]
        embedder=None,  # type: ignore[arg-type]
        reranker=None,
        checkpointer=None,  # type: ignore[arg-type]
        intake_graph=None,  # type: ignore[arg-type]
        jwt_verifier=SupabaseJwtVerifier(jwt_secret=_SECRET),
    )
    app = create_app()

    async def _db() -> AsyncIterator[AsyncSession]:
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db_session] = _db
    app.dependency_overrides[get_services] = lambda: services

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # Reader submits a correction anonymously
        corr_res = await client.post(
            f"/api/notes/id/{note_id}/corrections",
            json={
                "issue_type": "timestamp",
                "details": "Quote starts at 02:18, not 02:12.",
                "timestamp_ms": 138000,
            },
        )
        assert corr_res.status_code == 201
        corr_id = corr_res.json()["id"]

        # Reader cannot open curator corrections queue
        denied = await client.get("/api/corrections", headers=_auth("reader-1"))
        assert denied.status_code == 403

        # Curator accepts correction and it appears publicly on the note
        accepted = await client.patch(
            f"/api/corrections/{corr_id}",
            headers=_auth("curator-1"),
            json={"status": "accepted", "curator_note": "Updated quote timestamp to 02:18."},
        )
        assert accepted.status_code == 200
        pub_corr = await client.get(f"/api/notes/{slug}/corrections")
        assert pub_corr.status_code == 200
        assert pub_corr.json()[0]["curator_note"] == "Updated quote timestamp to 02:18."

        # Save, mark studied, and record view/click/read events
        save_res = await client.put(f"/api/notes/id/{note_id}/save", headers=_auth("reader-1"))
        assert save_res.json() == {"saved": True}
        assert (
            await client.put(f"/api/notes/id/{note_id}/studied", headers=_auth("reader-1"))
        ).json() == {"studied": True}
        assert (
            await client.post(f"/api/notes/id/{note_id}/event", json={"event": "view"})
        ).status_code == 202
        assert (
            await client.post(f"/api/notes/id/{note_id}/event", json={"event": "source_click"})
        ).status_code == 202
        assert (
            await client.post(f"/api/notes/id/{note_id}/event", json={"event": "read_complete"})
        ).status_code == 202

        summary = await client.get("/api/account/summary", headers=_auth("reader-1"))
        assert summary.status_code == 200
        data = summary.json()
        assert data["analytics_scope"] == "mine"
        assert data["analytics_totals"] == {
            "views": 1,
            "saves": 1,
            "source_clicks": 1,
            "reads_completed": 1,
        }
        assert data["studied_count"] == 1
        assert len(data["saved_notes"]) == 1

    await engine.dispose()
