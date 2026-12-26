"""Integration tests for FastAPI REST routes and idempotent seed script."""

import time
from collections.abc import AsyncIterator
from typing import Any

import jwt
import pytest
from httpx import ASGITransport, AsyncClient
from langgraph.checkpoint.memory import MemorySaver
from scripts.seed_notes import seed_from_entries
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.auth import SupabaseJwtVerifier
from app.api.deps import AppServices, get_services
from app.db.models import Base, Profile
from app.db.repositories import (
    create_scene_note,
    publish_scene_note,
    upsert_canonical_film,
    upsert_canonical_person,
    upsert_film_credits,
)
from app.db.session import get_db_session
from app.domain.enums import (
    BudgetTier,
    ContributorKind,
    CreditRole,
    Department,
    NoteStatus,
    UserRole,
)
from app.domain.enums.source_type import SourceType
from app.domain.schemas import CreditInput, DraftNotePayload, FilmInput, QuoteItem
from app.main import create_app
from app.pipeline.graph import build_intake_graph
from app.services.search import NO_MATCHES_MESSAGE
from app.services.storage import StorageValidationError, validate_presign_request


class _FakeLookup:
    async def search_films(self, query: str) -> list[dict[str, Any]]:
        return [
            {
                "tmdb_id": 843,
                "title": "In the Mood for Love",
                "year": 2000,
                "poster_url": None,
                "source": "tmdb",
            }
        ]

    async def search_people(self, query: str) -> list[dict[str, Any]]:
        return [
            {
                "tmdb_person_id": 525,
                "name": "Christopher Nolan",
                "profile_url": None,
                "source": "tmdb",
            }
        ]

    async def get_film_credits(self, tmdb_id: int) -> list[dict[str, Any]]:
        return [
            {
                "tmdb_person_id": 10,
                "name": "Wong Kar-wai",
                "role": CreditRole.DIRECTOR.value,
                "job_title": "Director",
                "character_name": None,
                "profile_url": None,
            }
        ]


class _FakeStorage:
    async def presign_put(self, key: str, content_type: str, expires_s: int = 600) -> str:
        if ".." in key:
            raise StorageValidationError("Invalid storage object key.")
        return f"https://storage.example.test/upload/{key}?token=ok"

    def public_url(self, key: str) -> str:
        return f"https://storage.example.test/public/{key}"


class _FakeTranscriber:
    async def transcribe(
        self,
        *,
        source_type: SourceType,
        source_url: str | None = None,
        source_text: str | None = None,
        audio_storage_key: str | None = None,
    ) -> str:
        return (source_text or "We taped moving blankets just outside the frame line.").strip()


class _FakeDrafter:
    async def draft(
        self,
        *,
        raw_transcript: str,
        flagged_quotes: list[str] | None = None,
    ) -> DraftNotePayload:
        return DraftNotePayload(
            title="Stopping echo in an empty room",
            department=Department.SOUND,
            problem="Dialogue echoed loudly inside an empty room.",
            failed_attempt="Turning down the mic gain only made voices quiet.",
            fix="Taped moving blankets just outside the frame line.",
            lesson="Treat the room before swapping microphones.",
            tags=["echo", "room tone"],
            quotes=[
                QuoteItem(
                    quote="We taped moving blankets just outside the frame line.",
                    start_ms=134_000,
                    verified=False,
                )
            ],
        )


class _FakeEmbedder:
    async def embed(self, text: str) -> list[float]:
        if "sourdough" in text.lower():
            return [0.0, 0.0, 1.0]
        return [1.0, 0.0, 0.0]


_TEST_JWT_SECRET = "api-test-jwt-secret-key-at-least-32-bytes"


def _auth_headers(sub: str = "curator-test") -> dict[str, str]:
    token = jwt.encode(
        {
            "sub": sub,
            "email": f"{sub}@example.com",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
        },
        _TEST_JWT_SECRET,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def api_env() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        session.add(Profile(user_id="curator-test", role=UserRole.CURATOR.value))
        await session.commit()

    transcriber = _FakeTranscriber()
    drafter = _FakeDrafter()
    checkpointer = MemorySaver()
    services = AppServices(
        tmdb_lookup=_FakeLookup(),
        storage=_FakeStorage(),
        transcriber=transcriber,
        drafter=drafter,
        embedder=_FakeEmbedder(),
        reranker=None,
        checkpointer=checkpointer,
        intake_graph=build_intake_graph(
            deps=_make_deps(transcriber, drafter),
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


def _make_deps(transcriber: Any, drafter: Any) -> Any:
    from app.pipeline.state import IntakeDeps

    return IntakeDeps(transcriber=transcriber, drafter=drafter)


class TestHealthAndLookupRoutes:
    async def test_health_ok(self, api_env: tuple[AsyncClient, Any]) -> None:
        client, _ = api_env
        resp = await client.get("/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}

    async def test_ready_returns_200_when_db_responds(
        self, api_env: tuple[AsyncClient, Any]
    ) -> None:
        client, _ = api_env
        resp = await client.get("/ready")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ready"}

    async def test_ready_returns_503_when_db_is_unreachable(self) -> None:
        class _BrokenSession:
            async def execute(self, statement: Any) -> Any:
                raise RuntimeError("connection refused")

        app = create_app()

        async def _override_broken_db() -> AsyncIterator[Any]:
            yield _BrokenSession()

        app.dependency_overrides[get_db_session] = _override_broken_db
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.get("/ready")

        assert resp.status_code == 503
        assert resp.json()["detail"] == "Database is not reachable right now."

    async def test_lookup_films_people_and_credits(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            await upsert_canonical_film(
                session,
                FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
            )
            await upsert_canonical_person(session, "Priya Nair", None, None)
            await session.commit()

        films = await client.get("/api/lookup/films", params={"q": "harbor"})
        assert films.status_code == 200
        assert films.json()["items"][0]["source"] == "local"
        assert films.json()["items"][1]["tmdb_id"] == 843

        people = await client.get("/api/lookup/people", params={"q": "priya"})
        assert people.status_code == 200
        assert people.json()["items"][0]["source"] == "local"

        credits = await client.get("/api/lookup/films/843/credits")
        assert credits.status_code == 200
        assert credits.json()["items"][0]["name"] == "Wong Kar-wai"


class TestUploadPresignRoute:
    async def test_presign_valid_image_returns_upload_url_and_safe_key(
        self, api_env: tuple[AsyncClient, Any]
    ) -> None:
        client, _ = api_env
        resp = await client.post(
            "/api/uploads/presign",
            json={
                "filename": "still.png",
                "content_type": "image/png",
                "size_bytes": 1024,
                "purpose": "image",
            },
            headers=_auth_headers(),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["storage_key"].startswith("image/")
        assert data["storage_key"].endswith(".png")
        assert "upload_url" in data
        assert "public_url" in data

    async def test_presign_rejects_bad_mime_or_traversal_with_400(
        self, api_env: tuple[AsyncClient, Any]
    ) -> None:
        # Sanity check helper import matches route behavior.
        with pytest.raises(StorageValidationError):
            validate_presign_request("bad.html", "text/html", 500, "image")

        client, _ = api_env
        resp = await client.post(
            "/api/uploads/presign",
            json={
                "filename": "../evil.exe",
                "content_type": "application/x-msdownload",
                "size_bytes": 500,
                "purpose": "image",
            },
            headers=_auth_headers(),
        )
        assert resp.status_code == 400
        assert "detail" in resp.json()


class TestSubmissionApproveBrowseSearchFlow:
    async def test_submit_review_approve_browse_and_search_end_to_end(
        self, api_env: tuple[AsyncClient, Any]
    ) -> None:
        client, _ = api_env

        submit = await client.post(
            "/api/submissions",
            json={
                "film": {"title": "Empty Hall", "year": 2024, "budget_tier": "no_budget"},
                "credits": [
                    {
                        "name": "Priya Nair",
                        "role": "director",
                        "job_title": "Director",
                    }
                ],
                "source_type": "text",
                "source_text": "We taped moving blankets just outside the frame line.",
                "submitted_by_kind": ContributorKind.FILMMAKER.value,
                "submitted_by_name": "Priya Nair",
            },
            headers=_auth_headers(),
        )
        assert submit.status_code == 201
        created = submit.json()
        note_id = created["id"]
        assert created["status"] == NoteStatus.IN_REVIEW.value
        assert created["contributor_verified"] is False

        draft_resp = await client.get(
            f"/api/notes/id/{note_id}/draft", headers=_auth_headers()
        )
        assert draft_resp.status_code == 200
        draft_data = draft_resp.json()
        assert draft_data["quotes"][0]["verified"] is True

        approve_payload = {
            "title": draft_data["title"],
            "department": draft_data["department"],
            "problem": draft_data["problem"],
            "failed_attempt": draft_data["failed_attempt"],
            "fix": draft_data["fix"],
            "lesson": draft_data["lesson"],
            "tags": draft_data["tags"],
            "quotes": draft_data["quotes"],
        }
        approve = await client.post(
            f"/api/notes/id/{note_id}/approve",
            json=approve_payload,
            headers=_auth_headers(),
        )
        assert approve.status_code == 200
        published = approve.json()
        slug = published["slug"]
        assert published["status"] == NoteStatus.PUBLISHED.value

        listed = await client.get("/api/notes", params={"department": "sound"})
        assert listed.status_code == 200
        assert [item["slug"] for item in listed.json()] == [slug]

        detail = await client.get(f"/api/notes/{slug}")
        assert detail.status_code == 200
        assert detail.json()["credits"][0]["name"] == "Priya Nair"
        assert detail.json()["submitted_by_kind"] == "filmmaker"
        assert detail.json()["contributor_verified"] is False

        film_resp = await client.get(f"/api/films/{created['film_id']}")
        assert film_resp.status_code == 200
        assert film_resp.json()["title"] == "Empty Hall"

        person_id = film_resp.json()["credits"][0]["person_id"]
        person_resp = await client.get(f"/api/people/{person_id}")
        assert person_resp.status_code == 200
        assert person_resp.json()["name"] == "Priya Nair"

        hit = await client.get("/api/search", params={"q": "moving blankets echo"})
        assert hit.status_code == 200
        assert hit.json()["message"] is None
        assert hit.json()["results"][0]["slug"] == slug

        miss = await client.get("/api/search", params={"q": "sourdough bread recipe"})
        assert miss.status_code == 200
        assert miss.json()["results"] == []
        assert miss.json()["message"] == NO_MATCHES_MESSAGE

    async def test_note_by_slug_returns_404_when_missing(
        self, api_env: tuple[AsyncClient, Any]
    ) -> None:
        client, _ = api_env
        resp = await client.get("/api/notes/does-not-exist")
        assert resp.status_code == 404

    async def test_security_headers_are_set(self, api_env: tuple[AsyncClient, Any]) -> None:
        client, _ = api_env
        resp = await client.get("/health")
        assert resp.headers["x-content-type-options"] == "nosniff"
        assert resp.headers["x-frame-options"] == "DENY"
        assert "referrer-policy" in {k.lower() for k in resp.headers}

    async def test_cache_control_headers_and_editorial_guard(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            session.add(Profile(user_id="reader-test", role=UserRole.READER.value))
            await session.commit()

        depts = await client.get("/api/departments")
        assert depts.headers["cache-control"] == (
            "public, max-age=0, s-maxage=60, stale-while-revalidate=120"
        )

        notes = await client.get("/api/notes")
        assert notes.headers["cache-control"] == (
            "public, max-age=0, s-maxage=60, stale-while-revalidate=120"
        )

        search = await client.get("/api/search", params={"q": "echo"})
        assert search.headers["cache-control"] == (
            "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
        )

        me = await client.get("/api/me", headers=_auth_headers("reader-test"))
        assert me.headers["cache-control"] == "private, no-store"

        # Readers cannot tag submissions as official editorial content.
        denied = await client.post(
            "/api/submissions",
            json={
                "film": {"title": "Denied Film", "year": 2024, "budget_tier": "low"},
                "source_type": "text",
                "source_text": "Transcript text.",
                "submitted_by_kind": ContributorKind.EDITORIAL.value,
            },
            headers=_auth_headers("reader-test"),
        )
        assert denied.status_code == 403

    async def test_phase2_drafts_queue_patch_unpublish_delete_and_ids(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            session.add(Profile(user_id="reader-owner", role=UserRole.READER.value))
            await session.commit()

        # Reader creates a draft
        submit = await client.post(
            "/api/submissions",
            json={
                "film": {"title": "Night Pier", "year": 2025, "budget_tier": "low"},
                "credits": [{"name": "Sam Patel", "role": "cinematographer"}],
                "source_type": "text",
                "source_text": "We taped moving blankets just outside the frame line.",
                "submitted_by_kind": ContributorKind.COMMUNITY.value,
            },
            headers=_auth_headers("reader-owner"),
        )
        assert submit.status_code == 201
        note_id = submit.json()["id"]
        film_id = submit.json()["film_id"]

        # Reader sees own draft in /api/notes/mine with private no-store header
        mine = await client.get("/api/notes/mine", headers=_auth_headers("reader-owner"))
        assert mine.status_code == 200
        assert mine.headers["cache-control"] == "private, no-store"
        assert [row["id"] for row in mine.json()] == [note_id]

        # Reader cannot access curator queue
        queue_denied = await client.get("/api/queue", headers=_auth_headers("reader-owner"))
        assert queue_denied.status_code == 403

        # Curator sees pending draft in /api/queue
        queue = await client.get("/api/queue", headers=_auth_headers("curator-test"))
        assert queue.status_code == 200
        assert queue.headers["cache-control"] == "private, no-store"
        assert [row["id"] for row in queue.json()] == [note_id]

        # Owner updates draft via PATCH
        patch_payload = {
            "title": "Updated Pier Lighting",
            "department": "lighting",
            "problem": "Pier was dark.",
            "failed_attempt": "Small LED flickered.",
            "fix": "Bounced warm tungsten off muslin.",
            "lesson": "Test batteries on location.",
            "tags": ["night"],
            "quotes": [],
        }
        patched = await client.patch(
            f"/api/notes/id/{note_id}",
            json=patch_payload,
            headers=_auth_headers("reader-owner"),
        )
        assert patched.status_code == 200

        # Curator approves & publishes; detail includes film_id and credit.person_id
        approved = await client.post(
            f"/api/notes/id/{note_id}/approve",
            json=patch_payload,
            headers=_auth_headers("curator-test"),
        )
        assert approved.status_code == 200
        detail = approved.json()
        assert detail["film_id"] == film_id
        assert detail["credits"][0]["person_id"] is not None

        # Reader cannot edit or delete published note
        assert (
            await client.patch(
                f"/api/notes/id/{note_id}",
                json=patch_payload,
                headers=_auth_headers("reader-owner"),
            )
        ).status_code == 403
        assert (
            await client.delete(
                f"/api/notes/id/{note_id}",
                headers=_auth_headers("reader-owner"),
            )
        ).status_code == 403

        # Curator unpublishes note (drops from public GET /api/notes)
        unpub = await client.post(
            f"/api/notes/id/{note_id}/unpublish",
            headers=_auth_headers("curator-test"),
        )
        assert unpub.status_code == 200
        assert unpub.json()["status"] == NoteStatus.IN_REVIEW.value
        assert (await client.get(f"/api/notes/{detail['slug']}")).status_code == 404

        # Curator deletes note cleanly
        deleted = await client.delete(
            f"/api/notes/id/{note_id}",
            headers=_auth_headers("curator-test"),
        )
        assert deleted.status_code == 204
        assert (await client.get("/api/queue", headers=_auth_headers("curator-test"))).json() == []

    async def test_quote_first_optional_sections_lead_quote_and_film_cover_fallback(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            from app.db.repositories import create_scene_note, publish_scene_note

            film = await upsert_canonical_film(
                session,
                FilmInput(
                    title="Test Mainstream",
                    year=2021,
                    budget_tier=BudgetTier.STUDIO,
                    source_embed_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                ),
            )
            draft = DraftNotePayload(
                title="Keeping the sky hazy without blue",
                department=Department.LIGHTING,
                problem="Clear desert skies kept turning bright blue.",
                failed_attempt=None,
                fix="Built a sky-desaturating LUT before the shoot.",
                lesson=None,
                source_name="American Cinematographer",
                diagram_key="dune_light_wells",
                quotes=[
                    QuoteItem(
                        quote="We built a LUT that stripped the blue.",
                        start_ms=0,
                        verified=True,
                        speaker="Greig Fraser",
                        speaker_role="Cinematographer",
                        source_name="American Cinematographer",
                    )
                ],
            )
            note = await create_scene_note(
                session,
                film_id=film.id,
                draft=draft,
                raw_transcript="We built a LUT that stripped the blue.",
                source_type=SourceType.URL,
                source_url="https://theasc.com/article/dune-fear-is-the-mind-killer/",
                media=[],
            )
            await publish_scene_note(
                session, note_id=note.id, approved_payload=draft, chunks=[]
            )
            await session.commit()
            film_id = film.id
            slug = note.slug

        listed = await client.get("/api/notes")
        assert listed.status_code == 200
        item = listed.json()[0]
        assert item["source_name"] == "American Cinematographer"
        assert item["lead_quote"]["speaker"] == "Greig Fraser"
        assert item["cover_url"] == "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        assert item["cover_is_poster"] is False

        detail = await client.get(f"/api/notes/{slug}")
        assert detail.status_code == 200
        assert detail.json()["failed_attempt"] is None
        assert detail.json()["lesson"] is None
        assert detail.json()["diagram_key"] == "dune_light_wells"

        film_resp = await client.get(f"/api/films/{film_id}")
        assert film_resp.status_code == 200
        assert film_resp.json()["cover_url"] == "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"

    async def test_notes_tag_sort_offset_and_departments(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            from app.db.repositories import create_scene_note, publish_scene_note

            film = await upsert_canonical_film(
                session, FilmInput(title="Sort Film", year=2024, budget_tier=BudgetTier.LOW)
            )
            a_draft = DraftNotePayload(
                title="Beta Echo",
                department=Department.SOUND,
                problem="Echo.",
                failed_attempt="Gain down.",
                fix="Blankets.",
                lesson="Treat room.",
                tags=["echo", "room-tone"],
            )
            b_draft = DraftNotePayload(
                title="Alpha Lamp",
                department=Department.LIGHTING,
                problem="Flat.",
                failed_attempt="LED panel.",
                fix="One lamp.",
                lesson="Motivated light.",
                tags=["one-lamp"],
            )
            note_a = await create_scene_note(
                session,
                film_id=film.id,
                draft=a_draft,
                raw_transcript="Echo.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
            )
            note_b = await create_scene_note(
                session,
                film_id=film.id,
                draft=b_draft,
                raw_transcript="Lamp.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
            )
            await publish_scene_note(
                session, note_id=note_a.id, approved_payload=a_draft, chunks=[]
            )
            await publish_scene_note(
                session, note_id=note_b.id, approved_payload=b_draft, chunks=[]
            )
            await session.commit()

        by_tag = await client.get("/api/notes", params={"tag": "ECHO"})
        assert by_tag.status_code == 200
        assert [n["title"] for n in by_tag.json()] == ["Beta Echo"]

        by_title = await client.get("/api/notes", params={"sort": "title"})
        assert [n["title"] for n in by_title.json()] == ["Alpha Lamp", "Beta Echo"]

        paged = await client.get("/api/notes", params={"sort": "title", "limit": 1, "offset": 1})
        assert [n["title"] for n in paged.json()] == ["Beta Echo"]

        depts = await client.get("/api/departments")
        assert depts.status_code == 200
        assert depts.json() == {"lighting": 1, "sound": 1}

    async def test_rate_limiter_blocks_excess_requests(self) -> None:
        from app.api.rate_limit import SlidingWindowRateLimiter

        limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60.0)
        assert limiter.allow("ip:1") is True
        assert limiter.allow("ip:1") is True
        assert limiter.allow("ip:1") is False
        assert limiter.allow("ip:2") is True


class TestSeedScript:
    async def test_seed_from_entries_is_idempotent(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        _, factory = api_env
        entries = [
            {
                "film": {"title": "Charge", "year": 2022, "budget_tier": "indie"},
                "credits": [
                    CreditInput(name="Matthew Luhn", role=CreditRole.DIRECTOR).model_dump()
                ],
                "department": "lighting",
                "title": "Charge lighting breakdown",
                "problem": "Complex moody workshop scene.",
                "failed_attempt": "Too many ambient fill lights flattened contrast.",
                "fix": "Balanced key practicals with dark negative fill.",
                "lesson": "Keep shadows intentional to guide the eye.",
                "tags": ["open-movie", "lighting"],
                "quotes": [],
                "source_type": "url",
                "source_url": "https://studio.blender.org/films/charge/",
                "submitted_by_kind": "editorial",
                "submitted_by_name": "Cinerata",
                "status": "draft",
            }
        ]
        async with factory() as session:
            first_count = await seed_from_entries(session, entries)
            await session.commit()
            second_count = await seed_from_entries(session, entries)
            await session.commit()

        assert first_count == 1
        assert second_count == 0


class TestDirectoryAndRetryDraftRoutes:
    async def test_films_people_directories_and_prev_next_navigation(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, factory = api_env
        async with factory() as session:
            film = await upsert_canonical_film(
                session,
                FilmInput(
                    title="Dune: Part One",
                    year=2021,
                    poster_url="https://image.tmdb.org/t/p/w342/dune.jpg",
                    backdrop_url="https://image.tmdb.org/t/p/w1280/dune-bg.jpg",
                    budget_tier=BudgetTier.STUDIO,
                ),
            )
            await upsert_film_credits(
                session,
                film.id,
                [
                    CreditInput(
                        name="Greig Fraser",
                        role=CreditRole.CINEMATOGRAPHER,
                        job_title="Cinematographer",
                    )
                ],
            )
            first_draft = DraftNotePayload(
                title="First Dune Note",
                department=Department.LIGHTING,
                problem="No direct windows.",
                fix="Indirect light wells.",
                tags=["lighting"],
            )
            second_draft = DraftNotePayload(
                title="Second Dune Note",
                department=Department.COLOR,
                problem="Bright blue sky.",
                fix="Pre-set LUT.",
                tags=["color"],
            )
            first_note = await create_scene_note(
                session,
                film_id=film.id,
                draft=first_draft,
                raw_transcript="Indirect light wells.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
            )
            second_note = await create_scene_note(
                session,
                film_id=film.id,
                draft=second_draft,
                raw_transcript="Pre-set LUT.",
                source_type=SourceType.TEXT,
                source_url=None,
                media=[],
            )
            await publish_scene_note(
                session, note_id=first_note.id, approved_payload=first_draft, chunks=[]
            )
            await publish_scene_note(
                session, note_id=second_note.id, approved_payload=second_draft, chunks=[]
            )
            await session.commit()

        films_resp = await client.get("/api/films")
        assert films_resp.status_code == 200
        assert "s-maxage=60" in films_resp.headers["cache-control"]
        films = films_resp.json()
        assert len(films) == 1
        assert films[0]["title"] == "Dune: Part One"
        assert films[0]["backdrop_url"] == "https://image.tmdb.org/t/p/w1280/dune-bg.jpg"
        assert films[0]["note_count"] == 2

        people_resp = await client.get("/api/people")
        assert people_resp.status_code == 200
        people = people_resp.json()
        assert len(people) == 1
        assert people[0]["name"] == "Greig Fraser"
        assert people[0]["primary_role"] == "cinematographer"
        assert people[0]["film_count"] == 1
        assert people[0]["note_count"] == 2

        detail_resp = await client.get(f"/api/notes/{first_note.slug}")
        assert detail_resp.status_code == 200
        detail = detail_resp.json()
        assert detail["backdrop_url"] == "https://image.tmdb.org/t/p/w1280/dune-bg.jpg"
        assert detail["updated_at"] is not None
        assert detail["prev_note"] is not None or detail["next_note"] is not None

        film_resp = await client.get(f"/api/films/{film.id}")
        assert film_resp.status_code == 200
        assert film_resp.json()["backdrop_url"] == "https://image.tmdb.org/t/p/w1280/dune-bg.jpg"
        assert film_resp.json()["notes"][0]["backdrop_url"] == (
            "https://image.tmdb.org/t/p/w1280/dune-bg.jpg"
        )

    async def test_retry_draft_requires_owner_or_curator_and_updates_draft(
        self, api_env: tuple[AsyncClient, async_sessionmaker[AsyncSession]]
    ) -> None:
        client, _ = api_env
        sub_resp = await client.post(
            "/api/submissions",
            headers=_auth_headers("reader-owner"),
            json={
                "film": {"title": "Retry Film", "year": 2024, "budget_tier": "indie"},
                "source_type": "text",
                "source_text": "We bounced sunlight through narrow ceiling wells.",
            },
        )
        assert sub_resp.status_code == 201
        note_id = sub_resp.json()["id"]

        # Unrelated reader cannot retry someone else's draft.
        forbidden = await client.post(
            f"/api/notes/id/{note_id}/retry-draft",
            headers=_auth_headers("reader-other"),
        )
        assert forbidden.status_code == 403

        retried = await client.post(
            f"/api/notes/id/{note_id}/retry-draft",
            headers=_auth_headers("reader-owner"),
        )
        assert retried.status_code == 200
        assert retried.json()["id"] == note_id
        assert "quotes" in retried.json()
