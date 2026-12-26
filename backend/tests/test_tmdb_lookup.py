"""Tests for TMDB client mapping, TTL cache, bounded retries, and local+TMDB merge."""

from collections.abc import AsyncIterator

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.models import Base
from app.db.repositories import upsert_canonical_film, upsert_canonical_person
from app.domain.enums import BudgetTier, CreditRole
from app.domain.schemas import FilmInput
from app.services.tmdb import (
    MergedLookupService,
    TmdbLookupClient,
    TmdbNotConfiguredError,
    TmdbUnavailableError,
    map_tmdb_job_to_role,
)


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session

    await engine.dispose()


class TestJobMapping:
    @pytest.mark.parametrize(
        ("job", "expected"),
        [
            ("Director", CreditRole.DIRECTOR),
            ("Director of Photography", CreditRole.CINEMATOGRAPHER),
            ("Editor", CreditRole.EDITOR),
            ("Sound Designer", CreditRole.SOUND),
            ("Sound", CreditRole.SOUND),
            ("Supervising Sound Editor", CreditRole.SOUND),
            ("Production Sound Mixer", CreditRole.SOUND),
            ("Gaffer", CreditRole.LIGHTING),
            ("Key Grip", CreditRole.LIGHTING),
            ("Screenplay", CreditRole.WRITER),
            ("Producer", CreditRole.PRODUCER),
            ("Colorist", CreditRole.COLORIST),
            ("Original Music Composer", CreditRole.COMPOSER),
            ("Production Design", CreditRole.PRODUCTION_DESIGN),
            ("Costume Design", CreditRole.COSTUME),
            ("Visual Effects Supervisor", CreditRole.VFX),
            ("Focus Puller", CreditRole.CAMERA),
            ("Craft Service", CreditRole.OTHER),
        ],
    )
    def test_map_tmdb_job_to_role(self, job: str, expected: CreditRole) -> None:
        assert map_tmdb_job_to_role(job) == expected


class TestTmdbClient:
    async def test_search_films_caches_results_within_ttl(self) -> None:
        calls = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": 843,
                            "title": "In the Mood for Love",
                            "release_date": "2000-09-29",
                            "poster_path": "/poster.jpg",
                        }
                    ]
                },
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(api_key="test-key", http_client=http_client)
            first = await client.search_films("In the Mood")
            second = await client.search_films("in the mood")

        assert calls == 1
        assert first == second
        assert first[0]["tmdb_id"] == 843
        assert first[0]["year"] == 2000

    async def test_retries_on_503_then_succeeds(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                return httpx.Response(503, json={"status_message": "overloaded"})
            return httpx.Response(
                200,
                json={"results": [{"id": 525, "name": "Christopher Nolan", "profile_path": None}]},
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(
                api_key="test-key",
                http_client=http_client,
                max_retries=2,
            )
            results = await client.search_people("Nolan")

        assert attempts == 2
        assert results[0]["tmdb_person_id"] == 525

    async def test_raises_unavailable_after_exhausting_retries_on_429(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(429, json={"status_message": "rate limited"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(
                api_key="test-key",
                http_client=http_client,
                max_retries=2,
            )
            with pytest.raises(TmdbUnavailableError):
                await client.search_films("Harbor")

        # 1 initial attempt + 2 retries = 3 total HTTP requests
        assert attempts == 3

    async def test_does_not_retry_on_401_or_404(self) -> None:
        attempts = 0

        def handler(request: httpx.Request) -> httpx.Response:
            nonlocal attempts
            attempts += 1
            return httpx.Response(404, json={"status_message": "not found"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(
                api_key="test-key",
                http_client=http_client,
                max_retries=2,
            )
            with pytest.raises(TmdbUnavailableError):
                await client.get_film_credits(999999)

        assert attempts == 1

    async def test_raises_not_configured_when_api_key_missing(self) -> None:
        client = TmdbLookupClient(api_key="")
        with pytest.raises(TmdbNotConfiguredError):
            await client.search_films("Harbor")

    async def test_get_film_credits_maps_crew_and_cast(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "crew": [
                        {"id": 10, "name": "Wong Kar-wai", "job": "Director", "profile_path": None},
                        {
                            "id": 11,
                            "name": "Christopher Doyle",
                            "job": "Director of Photography",
                            "profile_path": "/doyle.jpg",
                        },
                        {"id": 12, "name": "William Chang", "job": "Editor", "profile_path": None},
                        {"id": 13, "name": "Tu Duu-chih", "job": "Sound", "profile_path": None},
                    ],
                    "cast": [
                        {
                            "id": 20,
                            "name": "Tony Leung",
                            "character": "Chow Mo-wan",
                            "profile_path": "/tony.jpg",
                        }
                    ],
                },
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(api_key="test-key", http_client=http_client)
            credits = await client.get_film_credits(843)

        by_name = {c["name"]: c for c in credits}
        assert by_name["Wong Kar-wai"]["role"] == CreditRole.DIRECTOR.value
        assert by_name["Christopher Doyle"]["role"] == CreditRole.CINEMATOGRAPHER.value
        assert by_name["William Chang"]["role"] == CreditRole.EDITOR.value
        assert by_name["Tu Duu-chih"]["role"] == CreditRole.SOUND.value
        assert by_name["Tony Leung"]["role"] == CreditRole.CAST.value
        assert by_name["Tony Leung"]["character_name"] == "Chow Mo-wan"

    async def test_get_film_credits_prioritizes_key_roles_and_deduplicates(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "crew": [
                        {"id": 1, "name": "Stunt A", "job": "Stunts", "profile_path": None},
                        {
                            "id": 2,
                            "name": "Set Dresser B",
                            "job": "Set Dresser",
                            "profile_path": None,
                        },
                        {
                            "id": 3,
                            "name": "Denis Villeneuve",
                            "job": "Director",
                            "profile_path": None,
                        },
                        {
                            "id": 3,
                            "name": "Denis Villeneuve",
                            "job": "Co-Director",
                            "profile_path": None,
                        },
                        {
                            "id": 4,
                            "name": "Greig Fraser",
                            "job": "Director of Photography",
                            "profile_path": None,
                        },
                        {"id": 5, "name": "Joe Walker", "job": "Editor", "profile_path": None},
                        {
                            "id": 6,
                            "name": "Hans Zimmer",
                            "job": "Original Music Composer",
                            "profile_path": None,
                        },
                    ],
                    "cast": [
                        {
                            "id": 7,
                            "name": "Timothée Chalamet",
                            "character": "Paul Atreides",
                            "profile_path": None,
                        }
                    ],
                },
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            client = TmdbLookupClient(api_key="test-key", http_client=http_client)
            credits = await client.get_film_credits(438631)

        names = [c["name"] for c in credits]
        # Director, DP, Editor, Composer, Cast must all come before unmapped Stunts/Set Dresser.
        assert names[:5] == [
            "Denis Villeneuve",
            "Greig Fraser",
            "Joe Walker",
            "Hans Zimmer",
            "Timothée Chalamet",
        ]
        assert names.count("Denis Villeneuve") == 1
        assert credits[0]["job_title"] == "Director"
        assert set(names[5:]) == {"Stunt A", "Set Dresser B"}


class TestMergedLookupService:
    async def test_merges_local_and_tmdb_films_without_duplicating_tmdb_id(
        self, db_session: AsyncSession
    ) -> None:
        await upsert_canonical_film(
            db_session,
            FilmInput(
                title="In the Mood for Love",
                year=2000,
                tmdb_id=843,
                budget_tier=BudgetTier.INDIE,
            ),
        )
        await db_session.commit()

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": 843,
                            "title": "In the Mood for Love",
                            "release_date": "2000-09-29",
                            "poster_path": "/dup.jpg",
                        },
                        {
                            "id": 999,
                            "title": "In the Mood for Testing",
                            "release_date": "2024-05-01",
                            "poster_path": None,
                        },
                    ]
                },
            )

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = MergedLookupService(
                TmdbLookupClient(api_key="test-key", http_client=http_client)
            )
            result = await service.search_films(db_session, "in the mood")

        assert result["source_warning"] is None
        items = result["items"]
        assert isinstance(items, list)
        assert [item["tmdb_id"] for item in items] == [843, 999]
        assert items[0]["source"] == "local"
        assert items[1]["source"] == "tmdb"

    async def test_returns_local_matches_and_warning_when_tmdb_is_down(
        self, db_session: AsyncSession
    ) -> None:
        await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        await upsert_canonical_person(db_session, "Priya Nair", None, None)
        await db_session.commit()

        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(503, json={"status_message": "down"})

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as http_client:
            service = MergedLookupService(
                TmdbLookupClient(api_key="test-key", http_client=http_client, max_retries=2)
            )
            films = await service.search_films(db_session, "harbor")
            people = await service.search_people(db_session, "priya")

        assert films["source_warning"] == "TMDB temporarily unavailable"
        assert people["source_warning"] == "TMDB temporarily unavailable"
        assert films["items"][0]["title"] == "Harbor Line"
        assert people["items"][0]["name"] == "Priya Nair"

    async def test_punctuation_only_query_does_not_match_every_local_row(
        self, db_session: AsyncSession
    ) -> None:
        await upsert_canonical_film(
            db_session,
            FilmInput(title="Harbor Line", year=2024, budget_tier=BudgetTier.LOW),
        )
        await upsert_canonical_person(db_session, "Priya Nair", None, None)
        await db_session.commit()

        service = MergedLookupService(TmdbLookupClient(api_key=""))
        films = await service.search_films(db_session, "!!!")
        people = await service.search_people(db_session, "...")

        assert films["items"] == []
        assert people["items"] == []
        assert films["source_warning"] == "TMDB API key not configured"
        assert people["source_warning"] == "TMDB API key not configured"
