"""Publish verified mainstream film breakdowns + keep genuine CGPress Cosmos Laundromat notes.

Every quote in this script was copied verbatim from a live public interview or forum page.
Removes only the 4 weak/Wikipedia-summary Blender notes (Sintel, Tears of Steel, Spring,
Elephants Dream) and fetches canonical TMDB artwork URLs live via `TMDB_API_KEY`.
"""

import asyncio
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.domain.enums.media_kind import MediaKind
from app.domain.enums.note_status import NoteStatus
from app.domain.enums.source_type import SourceType
from app.domain.schemas.credit import CreditInput
from app.domain.schemas.film import FilmInput
from app.domain.schemas.media import MediaItem
from app.domain.schemas.note import DraftNotePayload
from app.domain.schemas.quote import QuoteItem
from app.services.quote_verifier import verify_quotes
from app.services.search import GeminiEmbedder, build_index_chunks
from app.services.tmdb import TmdbLookupClient

# Drop only the 4 Blender notes built from Wikipedia/1-line blurbs.
# Keep the 2 genuine Mathieu Auvray (Cosmos Laundromat) CGPress interview notes for Low Budget.
_REMOVE_TITLES = (
    "Staying Hands-On From Storyboards Through Final Lighting on a Small Team",
    "Integrating Live-Action Plates With CG Environments in One Open Pipeline",
    "Telling a Complete Mountain Fantasy With Zero Spoken Dialogue",
    "Publishing an Entire Short Film With Open Source Tools and Files",
    # Re-inserted cleanly below with updated quote-first speaker attribution & Low Budget tier.
    "Trading Gray Fog for Sunset Light on a Bleak Opening Scene",
    "Switching From Handheld Realism to Dolly Moves Between Story Worlds",
)

VERIFIED_MAINSTREAM_NOTES: list[dict[str, Any]] = [
    {
        "film": {
            "title": "Dune",
            "display_title": "Dune: Part One",
            "year": 2021,
            "tier": "studio",
        },
        "credits": [
            {"name": "Greig Fraser", "role": CreditRole.CINEMATOGRAPHER, "job": "Cinematographer"},
            {"name": "Denis Villeneuve", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.LIGHTING,
        "title": "Lighting a 150-Foot Palace Hallway Through Indirect Light Wells",
        "source_type": SourceType.URL,
        "source_name": "American Cinematographer",
        "source_url": "https://theasc.com/article/dune-fear-is-the-mind-killer/",
        "diagram_key": None,
        "raw_transcript": (
            "The buildings that the people live in are made of rock and built like fortresses "
            "to protect them from the sun and keep them cool. There's no direct light coming "
            "through windows. Sunlight is reflected into 'light wells' — channels designed "
            "into the hallways that create indirect light. We wanted that to feel bright, "
            "sourcey and directional. I've talked a lot about Digital Sputnik DS fixtures in "
            "the past, but they truly provide a dimensionality and depth of color that I've "
            "not found in any other LED source. The source is only RGB, but the camera sensors "
            "are only RGB as well. We couldn't find enough of them for Dune, so we worked with "
            "a lot of other fixtures for backgrounds and reserved the DS and Creamsource "
            "fixtures for the talent."
        ),
        "problem": (
            "Interior palace hallways had no direct windows, so sunlight had to feel bright "
            "and directional through recessed ceiling light wells."
        ),
        "failed_attempt": None,
        "fix": (
            "Fraser lit backgrounds with LED strips through the light wells and reserved "
            "Digital Sputnik DS and Creamsource fixtures for actors."
        ),
        "lesson": None,
        "tags": ["lighting", "led", "interiors", "sci-fi"],
        "quotes": [
            {
                "quote": (
                    "Sunlight is reflected into 'light wells' — channels designed into the "
                    "hallways that create indirect light. We wanted that to feel bright, "
                    "sourcey and directional."
                ),
                "start_ms": 0,
                "speaker": "Greig Fraser",
                "speaker_role": "Cinematographer",
            },
            {
                "quote": (
                    "We couldn't find enough of them for Dune, so we worked with a lot of "
                    "other fixtures for backgrounds and reserved the DS and Creamsource "
                    "fixtures for the talent."
                ),
                "start_ms": 0,
                "speaker": "Greig Fraser",
                "speaker_role": "Cinematographer",
            },
        ],
        "media": [],
    },
    {
        "film": {
            "title": "Dune",
            "display_title": "Dune: Part One",
            "year": 2021,
            "tier": "studio",
        },
        "credits": [
            {"name": "Greig Fraser", "role": CreditRole.CINEMATOGRAPHER, "job": "Cinematographer"},
            {"name": "Denis Villeneuve", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.COLOR,
        "title": "Pulling Blue Out of Clear Desert Skies With a Pre-Set LUT",
        "source_type": SourceType.URL,
        "source_name": "American Cinematographer",
        "source_url": "https://theasc.com/article/dune-fear-is-the-mind-killer/",
        "diagram_key": None,
        "raw_transcript": (
            "We had reference images of these hazy skies from Abu Dhabi, and Denis really "
            "loved those. But the reality is we knew we'd have days of clear skies and would "
            "get that blue, so we had to find a way to treat the skies — partially "
            "photographically and partially in post — to get the look that Denis wanted. "
            "The look of the skies started with the LUT, then [progressed to] how I exposed "
            "and shot on location, and then it was refined further in the color suite. "
            "It's important to recognize that color timing is a huge part of the photography, "
            "especially with digital tools today."
        ),
        "problem": (
            "Clear desert shoot days turned Arrakis skies blue instead of the hazy, pale "
            "look Denis Villeneuve wanted."
        ),
        "failed_attempt": None,
        "fix": (
            "Fraser and colorist Dave Cole built a LUT in prep to pull blue out, skipped "
            "polarizers on location, and finished desaturating in the grade."
        ),
        "lesson": None,
        "tags": ["color", "lut", "exterior", "desert"],
        "quotes": [
            {
                "quote": (
                    "But the reality is we knew we'd have days of clear skies and would get "
                    "that blue, so we had to find a way to treat the skies — partially "
                    "photographically and partially in post — to get the look that Denis wanted."
                ),
                "start_ms": 0,
                "speaker": "Greig Fraser",
                "speaker_role": "Cinematographer",
            },
            {
                "quote": (
                    "The look of the skies started with the LUT, then [progressed to] how I "
                    "exposed and shot on location, and then it was refined further in the color "
                    "suite."
                ),
                "start_ms": 0,
                "speaker": "Greig Fraser",
                "speaker_role": "Cinematographer",
            },
        ],
        "media": [],
    },
    {
        "film": {"title": "Sound of Metal", "year": 2019, "tier": "indie"},
        "credits": [
            {"name": "Mikkel E.G. Nielsen", "role": CreditRole.EDITOR, "job": "Film Editor"},
            {"name": "Nicolas Becker", "role": CreditRole.SOUND, "job": "Sound Designer"},
            {"name": "Darius Marder", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.EDITING,
        "title": "Testing Cochlear Implant Noise Inside an 8-Track Picture Edit",
        "source_type": SourceType.URL,
        "source_name": "Art of the Cut",
        "source_url": (
            "https://www.provideocoalition.com/"
            "art-of-the-cut-with-mikkel-e-g-nielsen-on-editing-sound-of-metal/"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "I got a lot of atmospheres from Nicolas. I tried to limit myself to only work "
            "with eight audio tracks so the dialog in mono, and then you would have the "
            "atmosphere stereo to broaden it out, and then I would play around with filters "
            "and drones to create the tinnitus sound to just have the sense and feeling of "
            "when to go in or out of Ruben's head. And then, to your point about sound design, "
            "from the moment Ruben gets his cochlear implants, Nicholas had given me a program "
            "called IRCAN which is some sort of equalizer program that you run everything "
            "through. So I would export the whole ending and run it through this program and "
            "that would filter it so it sounded like this digital noise. I would watch "
            "everything with that and then I could go in and out and see when do we want to "
            "be inside of his head and when do we want to be outside? How long can you actually "
            "stay in that insane digital sound?"
        ),
        "problem": (
            "Cutting picture alone gave no honest feel for how long an audience could sit "
            "inside distorted tinnitus or cochlear-implant audio."
        ),
        "failed_attempt": None,
        "fix": (
            "Nielsen capped his Avid timeline to 8 tracks and ran exported scenes through "
            "Nicolas Becker's IRCAN filter while editing."
        ),
        "lesson": None,
        "tags": ["editing", "sound-design", "pov", "avid"],
        "quotes": [
            {
                "quote": (
                    "I tried to limit myself to only work with eight audio tracks so the dialog "
                    "in mono, and then you would have the atmosphere stereo to broaden it out"
                ),
                "start_ms": 0,
                "speaker": "Mikkel E.G. Nielsen",
                "speaker_role": "Film Editor",
            },
            {
                "quote": (
                    "I would watch everything with that and then I could go in and out and see "
                    "when do we want to be inside of his head and when do we want to be outside? "
                    "How long can you actually stay in that insane digital sound?"
                ),
                "start_ms": 0,
                "speaker": "Mikkel E.G. Nielsen",
                "speaker_role": "Film Editor",
            },
        ],
        "media": [],
    },
    {
        "film": {"title": "Hail, Caesar!", "year": 2016, "tier": "studio"},
        "credits": [
            {"name": "Roger Deakins", "role": CreditRole.CINEMATOGRAPHER, "job": "Cinematographer"},
            {"name": "Joel Coen", "role": CreditRole.DIRECTOR, "job": "Director"},
            {"name": "Ethan Coen", "role": CreditRole.DIRECTOR, "job": "Director"},
        ],
        "department": Department.LIGHTING,
        "title": "Sharpening Back-Wall Shadows With a Distant 10K or T12",
        "source_type": SourceType.URL,
        "source_name": "Team Deakins Forums",
        "source_url": (
            "https://www.rogerdeakins.com/forums/topic/"
            "hail-caesar-cinematography-class-final/#post-265668"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "Hello, for my Cinematography II class at Chapman University we had to pick any "
            "still and recreate the lighting and camera choices to the best of our ability. "
            "I chose this still from Hail, Caesar! and I was wondering how close I was and "
            "what feedback you might have? Thank you! "
            "Looks pretty good. The pattern on the back wall is a little dull and less defined. "
            "I probably used a 10K or a T12, a much stronger source and I placed it further away."
        ),
        "problem": (
            "A student recreation of a Hail, Caesar! setup produced a dull, soft shadow "
            "pattern on the back wall."
        ),
        "failed_attempt": None,
        "fix": (
            "Deakins noted the original used a stronger hard tungsten lamp (10K or T12) "
            "pushed much further back."
        ),
        "lesson": None,
        "tags": ["lighting", "shadows", "tungsten", "hard-light"],
        "quotes": [
            {
                "quote": (
                    "The pattern on the back wall is a little dull and less defined. I probably "
                    "used a 10K or a T12, a much stronger source and I placed it further away."
                ),
                "start_ms": 0,
                "speaker": "Roger Deakins",
                "speaker_role": "Cinematographer",
            }
        ],
        "media": [],
    },
    {
        "film": {"title": "Avatar: The Way of Water", "year": 2022, "tier": "studio"},
        "credits": [
            {"name": "James Cameron", "role": CreditRole.DIRECTOR, "job": "Director / Editor"},
            {"name": "Stephen Rivkin", "role": CreditRole.EDITOR, "job": "Film Editor"},
            {"name": "John Refoua", "role": CreditRole.EDITOR, "job": "Film Editor"},
        ],
        "department": Department.CAMERA,
        "title": "Using 12 to 16 Handheld Reference Cameras to Lock Performances First",
        "source_type": SourceType.URL,
        "source_name": "ProVideo Coalition",
        "source_url": (
            "https://www.provideocoalition.com/"
            "exclusive-interview-with-james-cameron-and-the-avatar-2-editorial-team/"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "We always shot between 12 and 16—these were HD video that had a very long zoom "
            "lens so that these guys could zoom in. Typically they would be handheld and they "
            "would move around as a very agile crew, limited only by their cabling. So "
            "somebody would grab what we called the stupid wide, just so that we had a "
            "reference point for everybody. But the key to it was that I knew standing there "
            "as a director that later wearing the editor hat, if I didn't have that closeup I "
            "wouldn't be able to evaluate the actor's performance. The goal is to preserve "
            "those performances in an edit friendly way, so that we can look at them in the "
            "cutting room, see where everybody was, see what they were doing, and have a tight "
            "closeup of every single split second of the actor's work."
        ),
        "problem": (
            "Inside a bare performance-capture stage, editorial needed tight close-ups of "
            "every actor's face before virtual cameras existed."
        ),
        "failed_attempt": None,
        "fix": (
            "Cameron ran 12 to 16 handheld HD reference cameras with long zooms plus one wide "
            "reference camera so editors could judge every facial beat."
        ),
        "lesson": None,
        "tags": ["camera", "editing", "performance-capture", "coverage"],
        "quotes": [
            {
                "quote": (
                    "We always shot between 12 and 16—these were HD video that had a very long "
                    "zoom lens so that these guys could zoom in. Typically they would be "
                    "handheld and they would move around as a very agile crew, limited only by "
                    "their cabling."
                ),
                "start_ms": 0,
                "speaker": "James Cameron",
                "speaker_role": "Director & Editor",
            },
            {
                "quote": (
                    "if I didn't have that closeup I wouldn't be able to evaluate the actor's "
                    "performance."
                ),
                "start_ms": 0,
                "speaker": "James Cameron",
                "speaker_role": "Director & Editor",
            },
        ],
        "media": [],
    },
    {
        "film": {"title": "Wuthering Heights", "year": 2026, "tier": "studio"},
        "credits": [
            {
                "name": "Linus Sandgren",
                "role": CreditRole.CINEMATOGRAPHER,
                "job": "Cinematographer",
            },
            {"name": "David Sinfield", "role": CreditRole.LIGHTING, "job": "Gaffer"},
        ],
        "department": Department.LIGHTING,
        "title": "Using Grey Grid Cloths to Stop Excess Bounce on High Stage Sets",
        "source_type": SourceType.URL,
        "source_name": "British Cinematographer",
        "source_url": (
            "https://britishcinematographer.co.uk/linus-sandgren-asc-fsf-wuthering-heights/"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "If a key light had spill hitting the grey grid cloths, it didn't bounce any "
            "excess light back onto the set which made things quicker and easier, especially "
            "if we didn't need to flag every piece of spill light. It also enabled us to shoot "
            "off the Rosco SoftDrop for some scenes and became an extension of the overcast "
            "sky which helped due to our aspect ratio and high sets on the Wuthering Heights "
            "stage. Mixing tungsten and LED sources throughout gave a lovely mix of natural "
            "colour, especially through the grey grid cloths. Tungsten fresnels are always "
            "good when run low on a dimmer for a beautiful warm light. You can also achieve "
            "these on LEDs but we like how the film absorbed the tungsten sources when we "
            "tested and the hard single controllable light the fresnels gave."
        ),
        "problem": (
            "Flagging every bit of stray spill light off tall stage ceilings slowed down "
            "lighting setups."
        ),
        "failed_attempt": None,
        "fix": (
            "Gaffer David Sinfield used grey grid cloths that absorbed excess spill without "
            "bouncing light back onto the set."
        ),
        "lesson": None,
        "tags": ["lighting", "grip", "diffusion", "tungsten"],
        "quotes": [
            {
                "quote": (
                    "If a key light had spill hitting the grey grid cloths, it didn't bounce "
                    "any excess light back onto the set which made things quicker and easier, "
                    "especially if we didn't need to flag every piece of spill light"
                ),
                "start_ms": 0,
                "speaker": "David Sinfield",
                "speaker_role": "Gaffer",
            },
            {
                "quote": (
                    "we like how the film absorbed the tungsten sources when we tested and the "
                    "hard single controllable light the fresnels gave."
                ),
                "start_ms": 0,
                "speaker": "David Sinfield",
                "speaker_role": "Gaffer",
            },
        ],
        "media": [],
    },
    # Kept genuine interview-backed Blender Open Movie notes (Low Budget section).
    {
        "film": {
            "title": "Cosmos Laundromat",
            "year": 2015,
            "tier": "low",
            "source_embed_url": "https://www.youtube.com/watch?v=Y-rmzh0PI3c",
        },
        "credits": [
            {"name": "Mathieu Auvray", "role": CreditRole.DIRECTOR, "job": "Director"},
            {"name": "Esther Wouda", "role": CreditRole.WRITER, "job": "Writer"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job": "Producer"},
        ],
        "department": Department.LIGHTING,
        "title": "Trading Gray Fog for Sunset Light on a Bleak Opening Scene",
        "source_type": SourceType.TEXT,
        "source_name": "CGPress",
        "source_url": (
            "https://cgpress.org/archives/cgarticles/"
            "mathieu-auvray-on-the-making-of-cosmos-laundromat/2"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "The island changed a lot, at first I was aiming for a very dark, foggy and gray "
            "early morning with dew and low light. But we couldn't make this look nice and "
            "since we had a depressing opening we decided not to over charge the sadness and "
            "bring some hope to what Franck was doing. So I went for a sunset, with Franck "
            "going to the sun, to leave his darkness behind."
        ),
        "problem": (
            "A bleak opening island scene needed separation and mood without turning muddy "
            "and unreadable."
        ),
        "failed_attempt": (
            "A dark, foggy, gray early morning didn't look good and stacked too much sadness "
            "onto the scene."
        ),
        "fix": (
            "Switched the island opening to sunset light with the character walking toward "
            "the sun."
        ),
        "lesson": None,
        "tags": ["lighting", "mood", "exterior", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "at first I was aiming for a very dark, foggy and gray early morning with "
                    "dew and low light."
                ),
                "start_ms": 0,
                "speaker": "Mathieu Auvray",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "So I went for a sunset, with Franck going to the sun, to leave his "
                    "darkness behind."
                ),
                "start_ms": 0,
                "speaker": "Mathieu Auvray",
                "speaker_role": "Director",
            },
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/cosmos_laundromat_franck.jpg",
                "kind": MediaKind.AFTER,
                "caption": (
                    "Cosmos Laundromat (2015) — Franck on the island, CC BY 3.0 Blender Foundation"
                ),
            }
        ],
    },
    {
        "film": {
            "title": "Cosmos Laundromat",
            "year": 2015,
            "tier": "low",
            "source_embed_url": "https://www.youtube.com/watch?v=Y-rmzh0PI3c",
        },
        "credits": [
            {"name": "Mathieu Auvray", "role": CreditRole.DIRECTOR, "job": "Director"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job": "Producer"},
        ],
        "department": Department.CAMERA,
        "title": "Switching From Handheld Realism to Dolly Moves Between Story Worlds",
        "source_type": SourceType.TEXT,
        "source_name": "CGPress",
        "source_url": (
            "https://cgpress.org/archives/cgarticles/"
            "mathieu-auvray-on-the-making-of-cosmos-laundromat/2"
        ),
        "diagram_key": None,
        "raw_transcript": (
            "For the first scene, the Island, I wanted to anchor this into reality the most "
            "I could. I wanted to plant the idea that this is the real world. The first world, "
            "Franck's world. So I decided to shoot it as if there was a camera guy holding the "
            "camera, almost like a documentary. But as soon as the tornado picks up Franck and "
            "he's sent into the other worlds, the camera and cinematography would have to be "
            "treated more normally with proper dolly moves in a more standard way, to be more "
            "discrete and focus a bit more on telling the story."
        ),
        "problem": (
            "Moving from a grounded real world into surreal worlds needed a clear shift in "
            "camera feel."
        ),
        "failed_attempt": None,
        "fix": (
            "Shot the opening like a handheld documentary camera, then switched to quieter "
            "dolly moves once the story moves into the other worlds."
        ),
        "lesson": None,
        "tags": ["camera", "handheld", "dolly", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "So I decided to shoot it as if there was a camera guy holding the camera, "
                    "almost like a documentary."
                ),
                "start_ms": 0,
                "speaker": "Mathieu Auvray",
                "speaker_role": "Director",
            },
            {
                "quote": (
                    "the camera and cinematography would have to be treated more normally with "
                    "proper dolly moves in a more standard way"
                ),
                "start_ms": 0,
                "speaker": "Mathieu Auvray",
                "speaker_role": "Director",
            },
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/cosmos_laundromat_01.jpg",
                "kind": MediaKind.AFTER,
                "caption": "Cosmos Laundromat (2015) — CC BY-SA 4.0 Blender Foundation",
            }
        ],
    },
]


async def _resolve_tmdb_film(
    tmdb: TmdbLookupClient | None, title: str, year: int | None
) -> tuple[int | None, str | None, str | None]:
    if tmdb is None:
        return None, None, None
    try:
        hits = await tmdb.search_films(title)
        for hit in hits:
            hit_year = hit.get("year")
            if year is None or hit_year == year:
                return hit.get("tmdb_id"), hit.get("poster_url"), hit.get("backdrop_url")
        if hits:
            return hits[0].get("tmdb_id"), hits[0].get("poster_url"), hits[0].get("backdrop_url")
    except Exception as exc:
        print(f"TMDB film lookup skipped for {title!r}: {exc}")
    return None, None, None


async def _resolve_tmdb_person(
    tmdb: TmdbLookupClient | None, name: str
) -> tuple[int | None, str | None]:
    if tmdb is None:
        return None, None
    try:
        hits = await tmdb.search_people(name)
        for hit in hits:
            if str(hit.get("name") or "").lower() == name.lower():
                return hit.get("tmdb_person_id"), hit.get("profile_url")
        if hits:
            return hits[0].get("tmdb_person_id"), hits[0].get("profile_url")
    except Exception as exc:
        print(f"TMDB person lookup skipped for {name!r}: {exc}")
    return None, None


async def publish_all() -> None:
    settings = get_settings()
    session_factory = get_session_factory()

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

        async with session_factory() as session:
            assert isinstance(session, AsyncSession)
            # Clean out old Blender Wikipedia/blurb notes and stale Cosmos Laundromat versions.
            removed = 0
            for old_title in _REMOVE_TITLES:
                existing = (
                    await session.execute(select(SceneNote).where(SceneNote.title == old_title))
                ).scalars().all()
                for row in existing:
                    await session.delete(row)
                    removed += 1
            await session.flush()
            print(f"Removed {removed} old note row(s).")

            published_count = 0
            for entry in VERIFIED_MAINSTREAM_NOTES:
                title = entry["title"]
                f_info = entry["film"]
                search_title = f_info["title"]
                display_title = f_info.get("display_title", search_title)
                year = f_info.get("year")
                already = (
                    await session.execute(select(SceneNote).where(SceneNote.title == title))
                ).scalar_one_or_none()
                if already is not None:
                    # Backfill native 16:9 backdrop_url and clear legacy hardcoded SVG key.
                    already.diagram_key = None
                    film_row = await session.get(Film, already.film_id)
                    if film_row is not None and not film_row.backdrop_url:
                        _, poster_url, backdrop_url = await _resolve_tmdb_film(
                            tmdb, search_title, year
                        )
                        if poster_url and not film_row.poster_url:
                            film_row.poster_url = poster_url
                        if backdrop_url:
                            film_row.backdrop_url = backdrop_url
                            print(f"Backfilled backdrop: {display_title} ({year})")
                    print(f"Already exists (synced artwork/diagram_key): {title}")
                    continue

                tmdb_id, poster_url, backdrop_url = await _resolve_tmdb_film(
                    tmdb, search_title, year
                )

                film: Film = await upsert_canonical_film(
                    session,
                    FilmInput(
                        title=display_title,
                        year=year,
                        tmdb_id=tmdb_id,
                        poster_url=poster_url,
                        backdrop_url=backdrop_url,
                        source_embed_url=f_info.get("source_embed_url"),
                        budget_tier=BudgetTier(f_info["tier"]),
                    ),
                )
                film.budget_tier = BudgetTier(f_info["tier"]).value

                credits: list[CreditInput] = []
                for c in entry["credits"]:
                    pid, profile_url = await _resolve_tmdb_person(tmdb, c["name"])
                    credits.append(
                        CreditInput(
                            name=c["name"],
                            tmdb_person_id=pid,
                            profile_url=profile_url,
                            role=c["role"],
                            job_title=c.get("job"),
                        )
                    )
                await upsert_film_credits(session, film.id, credits)

                raw_quotes = [
                    QuoteItem(
                        quote=q["quote"],
                        start_ms=q["start_ms"],
                        verified=False,
                        speaker=q.get("speaker"),
                        speaker_role=q.get("speaker_role"),
                        source_name=q.get("source_name") or entry["source_name"],
                    )
                    for q in entry["quotes"]
                ]
                verified_quotes, mismatched = verify_quotes(raw_quotes, entry["raw_transcript"])
                if mismatched:
                    raise RuntimeError(
                        f"Quote verification failed for {title!r}: {mismatched}"
                    )

                draft = DraftNotePayload(
                    title=title,
                    department=entry["department"],
                    problem=entry["problem"],
                    failed_attempt=entry.get("failed_attempt"),
                    fix=entry["fix"],
                    lesson=entry.get("lesson"),
                    source_name=entry["source_name"],
                    diagram_key=entry.get("diagram_key"),
                    tags=entry["tags"],
                    quotes=verified_quotes,
                )
                media = [MediaItem.model_validate(m) for m in entry.get("media", [])]
                note = await create_scene_note(
                    session,
                    film_id=film.id,
                    draft=draft,
                    raw_transcript=entry["raw_transcript"],
                    source_type=entry["source_type"],
                    source_url=entry["source_url"],
                    source_name=entry["source_name"],
                    media=media,
                    status=NoteStatus.DRAFT,
                    submitted_by_kind=ContributorKind.EDITORIAL,
                    submitted_by_name="Cinerata",
                    contributor_verified=True,
                )
                chunks = build_index_chunks(note)
                if embedder is not None:
                    for chunk in chunks:
                        try:
                            chunk["embedding"] = await embedder.embed(str(chunk["content"]))
                        except Exception as exc:
                            print(f"Embedding failed for {title!r}: {exc}")
                            chunk["embedding"] = None
                await publish_scene_note(
                    session, note_id=note.id, approved_payload=draft, chunks=chunks
                )
                published_count += 1
                print(
                    f"Published: {display_title} ({year}) — {title} "
                    f"[tmdb={tmdb_id}, poster={'yes' if poster_url else 'no'}]"
                )

            await session.commit()
            print(f"Done. Published {published_count} verified note(s).")


if __name__ == "__main__":
    asyncio.run(publish_all())
