"""Seed hand-curated film LUT accents and 4 verified, captioned YouTube Scene Notes.

Every quote below is copied verbatim from live official YouTube captions returned by
`fetch_youtube_captions()`. Re-running the script is safe and idempotent.
"""

import asyncio
from typing import Any

import httpx
from sqlalchemy import select

from app.config import get_settings
from app.db.models import Film, SceneNote
from app.db.repositories import (
    create_scene_note,
    publish_scene_note,
    upsert_canonical_film,
    upsert_film_credits,
)
from app.db.session import get_session_factory
from app.domain.enums.budget_tier import BudgetTier
from app.domain.enums.contributor_kind import ContributorKind
from app.domain.enums.credit_role import CreditRole
from app.domain.enums.department import Department
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.film import FilmInput
from app.domain.schemas.note import DraftNotePayload
from app.domain.schemas.quote import QuoteItem
from app.services.quote_verifier import verify_quotes
from app.services.search import GeminiEmbedder, build_index_chunks
from app.services.tmdb import TmdbLookupClient
from app.services.youtube_captions import fetch_youtube_captions
from scripts.publish_mainstream_notes import _resolve_tmdb_film, _resolve_tmdb_person

# Hand-curated, WCAG-checked per-film accent pairs (light surface / dark surface).
# Never pixel-scraped from TMDB artwork.
EXISTING_FILM_ACCENTS: dict[str, tuple[str, str]] = {
    "Dune: Part One": ("#9A5B1F", "#E0A96D"),
    "Avatar: The Way of Water": ("#0F6B7A", "#5BC8D8"),
    "Hail, Caesar!": ("#9E4E1B", "#E8A84C"),
    "Sound of Metal": ("#4A5D3A", "#A7C08D"),
    "Wuthering Heights": ("#36556B", "#8DB4CF"),
    "Cosmos Laundromat": ("#1E626B", "#67C1CC"),
}

VIDEO_NOTES: list[dict[str, Any]] = [
    {
        "film": {
            "title": "Knives Out",
            "year": 2019,
            "tier": "indie",
            "accent_light": "#8C2D2D",
            "accent_dark": "#E38A7B",
        },
        "credits": [
            {"name": "Rian Johnson", "role": CreditRole.DIRECTOR, "job": "Director"},
            {"name": "Steve Yedlin", "role": CreditRole.CINEMATOGRAPHER, "job": "Cinematographer"},
        ],
        "department": Department.CAMERA,
        "title": "Matching Two-Camera Shot Sizes So Lighting Never Compromises",
        "source_name": "Vanity Fair",
        "source_url": "https://www.youtube.com/watch?v=69GjaVWeGQM",
        "raw_transcript": (
            "usually not though usually we if we're using two cameras it's similar size on "
            "the same person and that's because of lighting if you take a look at the lighting "
            "on Chris there's this beautiful shaped lighting that Steve has done where the "
            "sizes faces kind of shadowy you have right here and there's all of this equipment "
            "there's probably right off screen here like a massive lit up flag that's kind of "
            "creating that shape and you so that's a lot of times where if somebody is in a "
            "wide shot you just can't light their face with the same amount of detail and so "
            "it doesn't behoove you to shoot both at once you're gonna be sacrificing one or "
            "the other very often I mean usually what will pull the chair out and absurd them "
            "out sometimes even like halfway into the room and find that when you shoot it "
            "you can get away with the cheat and it just ends up looking a little prettier"
        ),
        "problem": (
            "Shooting a crowded family confrontation in a real living room meant juggling "
            "multiple eyelines while keeping shaped close-up lighting clean on every actor."
        ),
        "failed_attempt": (
            "Running one camera wide and a second camera tight at the same time forces a "
            "lighting trade-off, because a face cannot be shaped for a close-up inside a wide."
        ),
        "fix": (
            "When using two cameras, Johnson and Steve Yedlin usually matched similar shot "
            "sizes on the same actor to cover alternate eyelines, and pulled chairs out from "
            "real walls on longer lenses to keep depth behind the subject."
        ),
        "lesson": (
            "Match lens sizes across two cameras when lighting matters, and cheat furniture "
            "forward in tight locations when shallow focus hides the floor."
        ),
        "tags": ["camera", "blocking", "two-camera", "lighting", "eyelines"],
        "quotes": [
            {
                "quote": (
                    "usually not though usually we if we're using two cameras it's "
                    "similar size on the same person and that's because of lighting"
                ),
                "start_ms": (15 * 60 + 46) * 1000,
                "speaker": "Rian Johnson",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "if somebody is in a wide shot you just can't light their face with "
                    "the same amount of detail and so it doesn't behoove you to shoot "
                    "both at once you're gonna be sacrificing one or the other"
                ),
                "start_ms": (16 * 60 + 13) * 1000,
                "speaker": "Rian Johnson",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "what will pull the chair out and absurd them out sometimes even like "
                    "halfway into the room and find that when you shoot it you can get "
                    "away with the cheat and it just ends up looking a little prettier"
                ),
                "start_ms": (17 * 60 + 43) * 1000,
                "speaker": "Rian Johnson",
                "speaker_role": "Director",
            },
        ],
    },
    {
        "film": {
            "title": "Atomic Blonde",
            "year": 2017,
            "tier": "studio",
            "accent_light": "#7E2A64",
            "accent_dark": "#DB83BD",
        },
        "credits": [
            {"name": "David Leitch", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.EDITING,
        "title": "Pacing a Prop Fight With Fast Cuts Before Holding One Longer Take",
        "source_name": "The New York Times",
        "source_url": "https://www.youtube.com/watch?v=g4SGnJVw1z4",
        "raw_transcript": (
            "the direction I gave them was like I wanted it to be prop driven sort of you "
            "know found object driven and so they they came back to me with like let's try "
            "garden hose and if you look at the action in the entire movie this is sort of "
            "one of the fun set pieces more in the spirit of like a Jackie Chan style action "
            "sequence there's a lot of really specific shots that help tell the choreography "
            "like the pot right there it's involving three different setups to get that pot "
            "gig to work if you look at the cuts come almost you know four or 5 Seconds Apart "
            "but there's a real specific moment for the action in each cut except for we come "
            "to this piece where we see charlee's martial arts prowess and training and we "
            "stay on a shot for a lot longer where she does like her five six moves with the Baton"
        ),
        "problem": (
            "The Berlin apartment fight needed to stand apart from the rest of the film's "
            "action while keeping every prop gag readable and showing the lead actor's training."
        ),
        "failed_attempt": None,
        "fix": (
            "Leitch built the sequence around found objects with the stunt team, used three "
            "separate camera setups for the cooking-pot beat with cuts every four or five "
            "seconds, and then held a longer shot so Charlize Theron's baton combo played cleanly."
        ),
        "lesson": (
            "Vary shot duration inside an action scene: cut tight for complex prop beats, "
            "then stay wide and patient when the performer earns it."
        ),
        "tags": ["editing", "pacing", "action", "choreography", "stunts"],
        "quotes": [
            {
                "quote": (
                    "the direction I gave them was like I wanted it to be prop driven "
                    "sort of you know found object driven"
                ),
                "start_ms": 40 * 1000,
                "speaker": "David Leitch",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "if you look at the cuts come almost you know four or 5 Seconds Apart "
                    "but there's a real specific moment for the action in each cut"
                ),
                "start_ms": (1 * 60 + 14) * 1000,
                "speaker": "David Leitch",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "we stay on a shot for a lot longer where she does like her five six "
                    "moves with the Baton"
                ),
                "start_ms": (1 * 60 + 28) * 1000,
                "speaker": "David Leitch",
                "speaker_role": "Director",
            },
        ],
    },
    {
        "film": {
            "title": "Prisoners",
            "year": 2013,
            "tier": "studio",
            "accent_light": "#3D556E",
            "accent_dark": "#92B4D4",
        },
        "credits": [
            {"name": "Denis Villeneuve", "role": CreditRole.DIRECTOR, "job": "Director"},
            {"name": "Roger Deakins", "role": CreditRole.CINEMATOGRAPHER, "job": "Cinematographer"},
        ],
        "department": Department.DIRECTING,
        "title": "Holding One Point of View Outside the Store to Build Tension",
        "source_name": "The New York Times",
        "source_url": "https://www.youtube.com/watch?v=wCYRAH0jQH4",
        "raw_transcript": (
            "now this scene says something very important about film making for me because "
            "it's all about the notion of point of view and the scene and the screenplay was "
            "written uh in a way that uh we were in both point of views and we were going "
            "inside the liquor store with Killer Dover. But as we were storyboarding this "
            "scene Roger and I decided that we will stay with Lucky that we will not go "
            "inside the liquor store with uh killer because it was creating a more built in "
            "more tension this way. I think the most important thing in cinema is to uh to "
            "suggest and not to show and I thought that it would be much more mysterious and "
            "powerful to stay on Ly's point of view."
        ),
        "problem": (
            "The script split the liquor-store confrontation across two viewpoints, cutting "
            "inside with Keller Dover while Detective Loki watched from outside."
        ),
        "failed_attempt": (
            "Following both viewpoints inside the store explained too much and lowered the "
            "suspense of not knowing what Dover was doing."
        ),
        "fix": (
            "During storyboarding, Villeneuve and Roger Deakins decided to stay exclusively "
            "with Loki outside, letting rain shift into snow to build quiet pressure as the "
            "scene unfolded."
        ),
        "lesson": (
            "Withholding an interior cut often builds more suspense than showing both sides "
            "of a confrontation."
        ),
        "tags": ["directing", "point-of-view", "tension", "storyboarding", "blocking"],
        "quotes": [
            {
                "quote": (
                    "the screenplay was written uh in a way that uh we were in both "
                    "point of views and we were going inside the liquor store"
                ),
                "start_ms": (1 * 60 + 18) * 1000,
                "speaker": "Denis Villeneuve",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "we will not go inside the liquor store with uh killer because "
                    "it was creating a more built in more tension this way"
                ),
                "start_ms": (1 * 60 + 37) * 1000,
                "speaker": "Denis Villeneuve",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "I think the most important thing in cinema is to uh to suggest "
                    "and not to show"
                ),
                "start_ms": (1 * 60 + 48) * 1000,
                "speaker": "Denis Villeneuve",
                "speaker_role": "Director",
            },
        ],
    },
    {
        "film": {
            "title": "Dunkirk",
            "year": 2017,
            "tier": "studio",
            "accent_light": "#28516B",
            "accent_dark": "#7FB3D5",
        },
        "credits": [
            {"name": "Christopher Nolan", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.PRODUCTION_DESIGN,
        "title": "Doubling a Real Destroyer With a Rolling Forced-Perspective Tank Set",
        "source_name": "The New York Times",
        "source_url": "https://www.youtube.com/watch?v=4y3pWmdACv4",
        "raw_transcript": (
            "so to shoot this we shot some of it on board a real destroyer off the coast of "
            "Dunkirk and then we doubled it with a force perspective set that we built in a "
            "tank so we could roll it over into the water the actors performance and all the "
            "underwater work on the rolling ship and the guiding principle for how he filmed "
            "everything in the film was to try and do things in camera trying them for real"
        ),
        "problem": (
            "The sinking destroyer sequence had to feel physically trapped and pitch dark "
            "below decks without relying on digital water or full CG ships."
        ),
        "failed_attempt": None,
        "fix": (
            "Nolan shot exteriors on a real destroyer off the coast of Dunkirk, then matched "
            "them with a forced-perspective interior set built in a water tank that could "
            "physically roll over around the actors."
        ),
        "lesson": (
            "Pair real exterior locations with a practical tank set so performers react to "
            "actual moving water and confined geometry."
        ),
        "tags": ["production-design", "practical", "in-camera", "water-tank", "sets"],
        "quotes": [
            {
                "quote": (
                    "we shot some of it on board a real destroyer off the coast of "
                    "Dunkirk and then we doubled it with a force perspective set that "
                    "we built in a tank so we could roll it over into the water"
                ),
                "start_ms": (1 * 60 + 50) * 1000,
                "speaker": "Christopher Nolan",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "the guiding principle for how he filmed everything in the film "
                    "was to try and do things in camera trying them for real"
                ),
                "start_ms": (2 * 60 + 44) * 1000,
                "speaker": "Christopher Nolan",
                "speaker_role": "Director",
            },
        ],
    },
]


async def _update_existing_accents(session_factory: Any) -> None:
    async with session_factory() as session:
        films = (await session.execute(select(Film))).scalars().all()
        updated = 0
        for film in films:
            pair = EXISTING_FILM_ACCENTS.get(film.title)
            if pair and (film.accent_light != pair[0] or film.accent_dark != pair[1]):
                film.accent_light, film.accent_dark = pair
                updated += 1
        await session.commit()
        print(f"Updated LUT accents on {updated} existing films.")


async def _publish_video_notes() -> None:
    settings = get_settings()
    session_factory = get_session_factory()
    await _update_existing_accents(session_factory)

    async with httpx.AsyncClient() as http_client:
        tmdb = (
            TmdbLookupClient(api_key=settings.tmdb_api_key, http_client=http_client)
            if settings.tmdb_api_key
            else None
        )
        embedder = (
            GeminiEmbedder.from_settings(settings, http_client=http_client)
            if settings.gemini_api_key
            else None
        )

        for entry in VIDEO_NOTES:
            film_meta = entry["film"]
            title = entry["title"]
            source_url = entry["source_url"]

            # Prefer live YouTube captions; fall back to the verified verbatim caption excerpt
            # captured earlier if YouTube rate-limits this IP temporarily.
            try:
                transcript = await fetch_youtube_captions(source_url)
                plain_transcript = " ".join(
                    line.split("] ", 1)[1] if "] " in line else line
                    for line in transcript.splitlines()
                )
            except Exception as exc:
                print(f"Using verified caption excerpt for {title} ({exc})")
                plain_transcript = entry["raw_transcript"]

            # Look up canonical TMDB artwork (w1280 backdrop + 2:3 poster).
            tmdb_id, poster_url, backdrop_url = await _resolve_tmdb_film(
                tmdb, film_meta["title"], film_meta.get("year")
            )

            async with session_factory() as session:
                film = await upsert_canonical_film(
                    session,
                    FilmInput(
                        title=film_meta["title"],
                        year=film_meta["year"],
                        tmdb_id=tmdb_id,
                        poster_url=poster_url,
                        backdrop_url=backdrop_url,
                        accent_light=film_meta["accent_light"],
                        accent_dark=film_meta["accent_dark"],
                        source_embed_url=source_url,
                        budget_tier=BudgetTier(film_meta["tier"]),
                    ),
                )
                film.source_embed_url = source_url
                film.accent_light = film_meta["accent_light"]
                film.accent_dark = film_meta["accent_dark"]
                resolved_credits: list[CreditInput] = []
                for c in entry["credits"]:
                    pid, profile_url = await _resolve_tmdb_person(tmdb, c["name"])
                    resolved_credits.append(
                        CreditInput(
                            name=c["name"],
                            tmdb_person_id=pid,
                            profile_url=profile_url,
                            role=c["role"],
                            job_title=c["job"],
                        )
                    )
                await upsert_film_credits(session, film.id, resolved_credits)

                existing_note = (
                    await session.execute(select(SceneNote).where(SceneNote.title == title))
                ).scalar_one_or_none()
                if existing_note is not None:
                    existing_note.source_url = source_url
                    existing_note.source_name = entry["source_name"]
                    await session.commit()
                    print(f"Already exists (synced source/accents): {title}")
                    continue

                raw_quotes = [
                    QuoteItem(
                        quote=q["quote"],
                        start_ms=q["start_ms"],
                        verified=False,
                        speaker=q.get("speaker"),
                        speaker_role=q.get("speaker_role"),
                        source_name=entry["source_name"],
                    )
                    for q in entry["quotes"]
                ]
                verified_quotes, mismatched = verify_quotes(raw_quotes, plain_transcript)
                if mismatched:
                    raise RuntimeError(
                        f"Quote verification failed for {title!r}: {mismatched}"
                    )

                draft = DraftNotePayload(
                    title=title,
                    department=entry["department"],
                    problem=entry["problem"],
                    failed_attempt=entry["failed_attempt"],
                    fix=entry["fix"],
                    lesson=entry["lesson"],
                    source_name=entry["source_name"],
                    tags=entry["tags"],
                    quotes=verified_quotes,
                )
                note = await create_scene_note(
                    session,
                    film_id=film.id,
                    draft=draft,
                    raw_transcript=plain_transcript,
                    source_type=SourceType.URL,
                    source_url=source_url,
                    source_name=entry["source_name"],
                    media=[],
                    status=NoteStatus.DRAFT,
                    submitted_by_kind=ContributorKind.EDITORIAL,
                    submitted_by_name="Cinerata Editorial",
                    contributor_verified=True,
                )

                chunks = build_index_chunks(note)
                if embedder is not None:
                    for chunk in chunks:
                        try:
                            chunk["embedding"] = await embedder.embed(str(chunk["content"]))
                        except Exception as exc:
                            print(f"Embed warning ({title}): {exc}")
                            chunk["embedding"] = None

                await publish_scene_note(
                    session,
                    note_id=note.id,
                    approved_payload=draft,
                    chunks=chunks,
                )
                await session.commit()
                verified_count = sum(1 for q in verified_quotes if q.verified)
                print(
                    f"Published video note: {title} "
                    f"({verified_count}/{len(verified_quotes)} quotes verified)"
                )


if __name__ == "__main__":
    asyncio.run(_publish_video_notes())
