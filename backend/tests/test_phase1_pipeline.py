"""Phase 1 tests: Postgres tag SQL, async intake queue, slug regen, dedupe, revalidation."""

import asyncio
import time
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Any

import httpx
import jwt
import pytest
from httpx import ASGITransport, AsyncClient
from langgraph.checkpoint.memory import MemorySaver
from sqlalchemy import Boolean, Text, literal, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.auth import SupabaseJwtVerifier
from app.api.deps import AppServices, get_services
from app.db.models import Base, FilmCredit, Profile, SceneNote
from app.db.models.base import utc_now
from app.db.repositories import (
    create_scene_note,
    publish_scene_note,
    upsert_canonical_film,
    upsert_film_credits,
)
from app.db.session import get_db_session
from app.domain.enums import BudgetTier, CreditRole, Department, NoteStatus, SourceType, UserRole
from app.domain.schemas import CreditInput, DraftNotePayload, FilmInput, QuoteItem
from app.main import create_app
from app.pipeline.graph import build_intake_graph
from app.pipeline.state import IntakeDeps
from app.pipeline.worker import IntakeWorker
from app.services.revalidation import revalidate_frontend

_SECRET = "phase1-test-jwt-secret-key-at-least-32-bytes"


def _auth(sub: str = "curator-p1") -> dict[str, str]:
    tok = jwt.encode(
        {"sub": sub, "aud": "authenticated", "exp": int(time.time()) + 3600},
        _SECRET,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {tok}"}


def test_postgres_tag_filter_compiles_array_contains_not_like() -> None:
    tag_array = literal(["vfx"], type_=ARRAY(Text()))
    stmt = select(SceneNote.id).where(SceneNote.tags.op("@>", return_type=Boolean())(tag_array))
    compiled = str(stmt.compile(dialect=postgresql.dialect()))  # type: ignore[no-untyped-call]
    assert "scene_notes.tags @>" in compiled
    assert "LIKE" not in compiled.upper()


async def test_publish_regenerates_placeholder_slug_only_once() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async with factory() as session:
        film = await upsert_canonical_film(
            session,
            FilmInput(title="Dune: Part One", year=2021, budget_tier=BudgetTier.STUDIO),
        )
        note = await create_scene_note(
            session,
            film_id=film.id,
            draft=DraftNotePayload(
                title="Dune: Part One — Draft Note",
                department=Department.VFX,
                problem="Waiting",
                fix="Waiting",
            ),
            raw_transcript="",
            source_type=SourceType.URL,
            source_url="https://www.youtube.com/watch?v=D5H8Nfl-pGw",
            media=[],
        )
        assert note.slug == "dune-part-one-draft-note"

        published = await publish_scene_note(
            session,
            note_id=note.id,
            approved_payload=DraftNotePayload(
                title="Sand screens replace blue screens in sunlight",
                department=Department.VFX,
                problem="Blue spill polluted armor outdoors.",
                fix="Used sand-colored screens inverted in post.",
            ),
            chunks=[],
        )
        assert published.slug == "sand-screens-replace-blue-screens-in-sunlight"

        # Editing/republishing an already-real slug must preserve its permalink.
        republished = await publish_scene_note(
            session,
            note_id=note.id,
            approved_payload=DraftNotePayload(
                title="Completely renamed headline later",
                department=Department.VFX,
                problem="Blue spill polluted armor outdoors.",
                fix="Used sand-colored screens inverted in post.",
            ),
            chunks=[],
        )
        assert republished.slug == "sand-screens-replace-blue-screens-in-sunlight"

    await engine.dispose()


async def test_upsert_film_credits_avoids_blank_job_title_duplicate() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async with factory() as session:
        film = await upsert_canonical_film(
            session,
            FilmInput(title="Dune: Part One", year=2021, budget_tier=BudgetTier.STUDIO),
        )
        await upsert_film_credits(
            session,
            film.id,
            [
                CreditInput(
                    name="Denis Villeneuve", role=CreditRole.DIRECTOR, job_title="Director"
                ),
                CreditInput(name="Denis Villeneuve", role=CreditRole.DIRECTOR, job_title=None),
            ],
        )
        await session.commit()
        rows = (await session.execute(select(FilmCredit))).scalars().all()
        assert len(rows) == 1
        assert rows[0].job_title == "Director"

    await engine.dispose()


async def test_async_submission_queue_returns_202_and_blocks_premature_approve() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as session:
        session.add(Profile(user_id="curator-p1", role=UserRole.CURATOR.value))
        await session.commit()

    class _SlowTranscriber:
        async def transcribe(self, **kwargs: Any) -> str:
            await asyncio.sleep(0.05)
            return "We lit the alley with one tungsten bulb."

    class _Drafter:
        async def draft(self, *, raw_transcript: str, **kwargs: Any) -> DraftNotePayload:
            return DraftNotePayload(
                title="One tungsten bulb in alley",
                department=Department.LIGHTING,
                problem="Flat overheads ruined contrast.",
                fix="Lit with one tungsten bulb.",
                tags=["night-exterior"],
                quotes=[
                    QuoteItem(
                        quote="We lit the alley with one tungsten bulb.",
                        start_ms=0,
                        verified=False,
                    )
                ],
            )

    graph = build_intake_graph(
        IntakeDeps(transcriber=_SlowTranscriber(), drafter=_Drafter()),
        checkpointer=MemorySaver(),
    )
    worker = IntakeWorker(intake_graph=graph, session_factory=factory, concurrency=1)
    await worker.start()
    services = AppServices(
        tmdb_lookup=None,  # type: ignore[arg-type]
        storage=None,  # type: ignore[arg-type]
        transcriber=_SlowTranscriber(),
        drafter=_Drafter(),
        embedder=None,  # type: ignore[arg-type]
        reranker=None,
        checkpointer=MemorySaver(),
        intake_graph=graph,
        jwt_verifier=SupabaseJwtVerifier(jwt_secret=_SECRET),
        intake_worker=worker,
    )
    app = create_app()

    async def _db() -> AsyncIterator[AsyncSession]:
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db_session] = _db
    app.dependency_overrides[get_services] = lambda: services

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                "/api/submissions",
                headers=_auth(),
                json={
                    "film": {"title": "Night Test", "year": 2025, "budget_tier": "low"},
                    "credits": [],
                    "source_type": "text",
                    "source_text": "We lit the alley with one tungsten bulb.",
                    "media": [],
                    "submitted_by_kind": "community",
                },
            )
            assert res.status_code == 202
            body = res.json()
            note_id = body["id"]
            assert body["intake_status"] == "queued"
            assert res.headers["Location"] == f"/api/notes/id/{note_id}/draft"

            # Premature approve while queued/running must return 409 Conflict.
            conflict = await client.post(
                f"/api/notes/id/{note_id}/approve",
                headers=_auth(),
                json={
                    "title": "Premature",
                    "department": "lighting",
                    "problem": "x",
                    "fix": "y",
                },
            )
            assert conflict.status_code == 409

            # Poll until worker finishes.
            for _ in range(40):
                draft_resp = await client.get(f"/api/notes/id/{note_id}/draft", headers=_auth())
                assert draft_resp.status_code == 200
                data = draft_resp.json()
                if data["intake_status"] == "ready":
                    assert data["status"] == NoteStatus.IN_REVIEW.value
                    assert data["title"] == "One tungsten bulb in alley"
                    assert data["quotes"][0]["verified"] is True
                    break
                await asyncio.sleep(0.05)
            else:
                pytest.fail("Intake worker did not finish in time")
    finally:
        await worker.stop()
        await engine.dispose()


async def test_worker_recovers_stale_running_jobs_on_startup() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async with factory() as session:
        film = await upsert_canonical_film(
            session, FilmInput(title="Stale Film", budget_tier=BudgetTier.LOW)
        )
        note = await create_scene_note(
            session,
            film_id=film.id,
            draft=DraftNotePayload(
                title="Stale — Draft Note",
                department=Department.SOUND,
                problem="Waiting",
                fix="Waiting",
            ),
            raw_transcript="Moved mic closer.",
            source_type=SourceType.TEXT,
            source_url=None,
            media=[],
        )
        note.intake_status = "running"
        note.intake_stage = "drafting"
        note.intake_updated_at = utc_now() - timedelta(minutes=10)
        note_id = note.id
        await session.commit()

    worker = IntakeWorker(
        intake_graph=None,  # type: ignore[arg-type]
        session_factory=factory,
        concurrency=1,
    )
    recovered = await worker.recover_orphaned_jobs()
    assert recovered == 1
    assert note_id in worker._in_flight
    await engine.dispose()


async def test_revalidate_frontend_posts_secret_header_and_skips_when_unset() -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"revalidated": True})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        await revalidate_frontend(
            frontend_url="http://localhost:3000",
            revalidate_secret="",
            http_client=client,
            tags=["notes"],
        )
        assert calls == []

        await revalidate_frontend(
            frontend_url="http://localhost:3000/",
            revalidate_secret="top-secret",
            http_client=client,
            tags=["notes", "films"],
            paths=["/", "/films"],
        )
    assert len(calls) == 1
    assert calls[0].headers["x-revalidate-secret"] == "top-secret"
    assert str(calls[0].url) == "http://localhost:3000/api/revalidate"
