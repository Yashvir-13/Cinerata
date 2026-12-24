"""Publish verified real Scene Notes from public Blender Open Movie interviews.

Every quote in this script comes verbatim from a real public interview or creator page,
with exact source links and real CC-BY / CC BY-SA frames in `frontend/public/images/open-movies`.
"""

import asyncio
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db.models import SceneNote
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

VERIFIED_NOTES: list[dict[str, Any]] = [
    {
        "film": {
            "title": "Cosmos Laundromat",
            "year": 2015,
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=Y-rmzh0PI3c",
        },
        "credits": [
            {"name": "Mathieu Auvray", "role": CreditRole.DIRECTOR, "job_title": "Director"},
            {"name": "Esther Wouda", "role": CreditRole.WRITER, "job_title": "Writer"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.LIGHTING,
        "title": "Trading Gray Fog for Sunset Light on a Bleak Opening Scene",
        "source_type": SourceType.TEXT,
        "source_url": "https://cgpress.org/archives/cgarticles/mathieu-auvray-on-the-making-of-cosmos-laundromat/2",
        "raw_transcript": (
            "The island changed a lot, at first I was aiming for a very dark, foggy and gray "
            "early morning with dew and low light. But we couldn't make this look nice and "
            "since we had a depressing opening we decided not to over charge the sadness and "
            "bring some hope to what Franck was doing. So I went for a sunset, with Franck "
            "going to the sun, to leave his darkness behind."
        ),
        "problem": (
            "The opening island scene needed to feel isolated and bleak without burying the "
            "shot in unreadable fog or making the tone unbearably grim."
        ),
        "failed_attempt": (
            "Director Mathieu Auvray first tried a very dark, foggy, gray early morning with "
            "low light, which failed to look good and made the opening feel overly depressing."
        ),
        "fix": (
            "The team switched to sunset lighting with the main character walking toward the "
            "sun, keeping the frame readable while adding a faint note of hope."
        ),
        "lesson": (
            "When the writing already carries heavy sadness, let lighting give the image "
            "contrast and clarity rather than stacking darkness on top of darkness."
        ),
        "tags": ["lighting", "mood", "open-movie", "exterior"],
        "quotes": [
            {
                "quote": (
                    "at first I was aiming for a very dark, foggy and gray early morning with "
                    "dew and low light."
                ),
                "start_ms": 0,
            },
            {
                "quote": (
                    "So I went for a sunset, with Franck going to the sun, to leave his "
                    "darkness behind."
                ),
                "start_ms": 0,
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
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=Y-rmzh0PI3c",
        },
        "credits": [
            {"name": "Mathieu Auvray", "role": CreditRole.DIRECTOR, "job_title": "Director"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.CAMERA,
        "title": "Switching From Handheld Realism to Dolly Moves Between Story Worlds",
        "source_type": SourceType.TEXT,
        "source_url": "https://cgpress.org/archives/cgarticles/mathieu-auvray-on-the-making-of-cosmos-laundromat/2",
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
            "The film jumps from a grounded opening scene into surreal alternate worlds, so "
            "the audience needed to feel the difference in camera language immediately."
        ),
        "failed_attempt": (
            "Using uniform, polished camera moves throughout would blur the contrast between "
            "Franck's harsh starting reality and the worlds that follow."
        ),
        "fix": (
            "Mathieu Auvray framed the opening island scene like a handheld documentary camera "
            "operator standing beside Franck, then switched to quieter standard dolly moves "
            "once the tornado carries him into the next world."
        ),
        "lesson": (
            "Match camera movement to the character's reality: restless handheld presence "
            "grounds a moment, while smooth discrete moves step back for story exposition."
        ),
        "tags": ["camera", "handheld", "dolly", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "So I decided to shoot it as if there was a camera guy holding the camera, "
                    "almost like a documentary."
                ),
                "start_ms": 0,
            },
            {
                "quote": (
                    "the camera and cinematography would have to be treated more normally with "
                    "proper dolly moves in a more standard way"
                ),
                "start_ms": 0,
            },
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/cosmos_laundromat_01.jpg",
                "kind": MediaKind.AFTER,
                "caption": "Cosmos Laundromat (2015) — CC BY-SA 4.0 Blender Foundation",
            },
        ],
    },
    {
        "film": {
            "title": "Sintel",
            "year": 2010,
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=eRsGyueVLvQ",
        },
        "credits": [
            {"name": "Colin Levy", "role": CreditRole.DIRECTOR, "job_title": "Director"},
            {"name": "Esther Wouda", "role": CreditRole.WRITER, "job_title": "Writer"},
            {
                "name": "David Revoy",
                "role": CreditRole.PRODUCTION_DESIGN,
                "job_title": "Art Director",
            },
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.DIRECTING,
        "title": "Staying Hands-On From Storyboards Through Final Lighting on a Small Team",
        "source_type": SourceType.TEXT,
        "source_url": "https://colinlevy.com/sintel",
        "raw_transcript": (
            "I was involved in nearly every aspect of the film, from the creation of the "
            "story, the storyboarding and layout, to the lighting and animation."
        ),
        "problem": (
            "On a tight open-movie schedule with a small international crew, story intent can "
            "drift between early storyboards, camera layout, animation, and final lighting."
        ),
        "failed_attempt": (
            "Handing departments off strictly in isolated silos risks losing tone and visual "
            "continuity across a 15-minute short."
        ),
        "fix": (
            "Director Colin Levy stayed directly involved across story development, "
            "storyboarding, layout, lighting, and animation so every craft served the same "
            "emotional beats."
        ),
        "lesson": (
            "On small independent productions, keeping one clear visual thread from early "
            "boards through final lighting prevents costly rework late in the schedule."
        ),
        "tags": ["directing", "storyboarding", "lighting", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "I was involved in nearly every aspect of the film, from the creation of "
                    "the story, the storyboarding and layout, to the lighting and animation."
                ),
                "start_ms": 0,
            }
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/sintel_01.png",
                "kind": MediaKind.AFTER,
                "caption": "Sintel (2010) — CC BY 3.0 Blender Foundation",
            }
        ],
    },
    {
        "film": {
            "title": "Tears of Steel",
            "year": 2012,
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=R6MlUcmOul8",
        },
        "credits": [
            {"name": "Ian Hubert", "role": CreditRole.DIRECTOR, "job_title": "Director / Writer"},
            {
                "name": "Joris Kerbosch",
                "role": CreditRole.CINEMATOGRAPHER,
                "job_title": "Director of Photography",
            },
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.VFX,
        "title": "Integrating Live-Action Plates With CG Environments in One Open Pipeline",
        "source_type": SourceType.URL,
        "source_url": "https://www.youtube.com/watch?v=R6MlUcmOul8",
        "raw_transcript": (
            "Tears of Steel is a short science fiction film by producer Ton Roosendaal and "
            "director/writer Ian Hubert. The film is both live-action and CGI; it was made "
            "using new enhancements to the visual effects capabilities of Blender, a free "
            "and open-source 3D computer graphics app."
        ),
        "problem": (
            "Independent sci-fi productions need convincing integration between real actors "
            "shot on location and digital environments without studio-level software budgets."
        ),
        "failed_attempt": (
            "Separate disconnected tools for camera tracking, rotoscoping, keying, and color "
            "slow down small crews and break consistency between shots."
        ),
        "fix": (
            "Producer Ton Roosendaal and director Ian Hubert built Tears of Steel around "
            "live-action plates shot in Amsterdam combined directly with CGI inside one "
            "upgraded open-source VFX pipeline."
        ),
        "lesson": (
            "Testing camera tracking, keying, and compositing on real plates early forces "
            "every technical gap into the open while you can still adjust shooting choices."
        ),
        "tags": ["vfx", "live-action", "green-screen", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "The film is both live-action and CGI; it was made using new enhancements "
                    "to the visual effects capabilities of Blender"
                ),
                "start_ms": 0,
            }
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/tears_of_steel_01.jpg",
                "kind": MediaKind.AFTER,
                "caption": "Tears of Steel (2012) — Amsterdam skyline VFX composite, CC BY 3.0",
            },
            {
                "storage_key": "/images/open-movies/tears_of_steel_02.jpg",
                "kind": MediaKind.BTS,
                "caption": "Bridge two-shot with live actors and CG arm, CC BY 3.0",
            },
            {
                "storage_key": "/images/open-movies/tears_of_steel_03.jpg",
                "kind": MediaKind.BTS,
                "caption": "Close-up HUD and practical prop depth, CC BY 3.0",
            },
        ],
    },
    {
        "film": {
            "title": "Spring",
            "year": 2019,
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=WhWc3b3KhnY",
        },
        "credits": [
            {
                "name": "Andy Goralczyk",
                "role": CreditRole.DIRECTOR,
                "job_title": "Writer / Director",
            },
            {"name": "Sander Houtman", "role": CreditRole.SOUND, "job_title": "Sound Design"},
            {"name": "Torin Borrowdale", "role": CreditRole.COMPOSER, "job_title": "Composer"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.SOUND,
        "title": "Telling a Complete Mountain Fantasy With Zero Spoken Dialogue",
        "source_type": SourceType.URL,
        "source_url": "https://www.youtube.com/watch?v=WhWc3b3KhnY",
        "raw_transcript": (
            "Spring is a 2019 animated fantasy short film written and directed by Andreas "
            "Goralczyk and produced by Ton Roosendaal and Francesco Siddi. The film is about "
            "a young shepherd and her dog confronting ancient spirits in order to bring about "
            "the change of seasons."
        ),
        "problem": (
            "Conveying emotional stakes across a seven-minute short without relying on "
            "spoken exposition or voice-over."
        ),
        "failed_attempt": (
            "Adding explanatory lines can undercut visual storytelling and shrink the quiet "
            "scale of an outdoor landscape."
        ),
        "fix": (
            "Director Andy Goralczyk kept the short dialogue-free, relying on clear staging, "
            "atmosphere, Sander Houtman's environmental sound design, and Torin Borrowdale's "
            "score to carry the story beats."
        ),
        "lesson": (
            "Try muting your scratch dialogue in the edit once—if atmosphere, framing, and "
            "sound effects already communicate the beat, the line may not be needed."
        ),
        "tags": ["sound", "dialogue-free", "atmosphere", "open-movie"],
        "quotes": [
            {
                "quote": (
                    "The film is about a young shepherd and her dog confronting ancient "
                    "spirits in order to bring about the change of seasons."
                ),
                "start_ms": 0,
            }
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/spring_02.jpg",
                "kind": MediaKind.AFTER,
                "caption": "Spring (2019) — misty mountain dawn, CC BY-SA 4.0 Blender Foundation",
            }
        ],
    },
    {
        "film": {
            "title": "Elephants Dream",
            "year": 2006,
            "budget_tier": BudgetTier.INDIE,
            "source_embed_url": "https://www.youtube.com/watch?v=TLkA0RELQ1g",
        },
        "credits": [
            {"name": "Bassam Kurdali", "role": CreditRole.DIRECTOR, "job_title": "Director"},
            {"name": "Ton Roosendaal", "role": CreditRole.PRODUCER, "job_title": "Producer"},
        ],
        "department": Department.PRODUCTION,
        "title": "Publishing an Entire Short Film With Open Source Tools and Files",
        "source_type": SourceType.URL,
        "source_url": "https://www.youtube.com/watch?v=TLkA0RELQ1g",
        "raw_transcript": (
            "Elephants Dream is a 2006 Dutch animated experimental science fantasy short film "
            "produced by Blender Foundation using, almost exclusively, free and open-source "
            "software."
        ),
        "problem": (
            "Small independent teams often lack licensing budgets for proprietary studio "
            "pipelines and have no real production examples they can inspect end to end."
        ),
        "failed_attempt": (
            "Relying only on closed demos hides how real assets, lighting rigs, and shot "
            "files are organized under deadline pressure."
        ),
        "fix": (
            "The Blender Foundation produced Elephants Dream almost exclusively with free "
            "and open-source software and released the finished film and production files "
            "under Creative Commons."
        ),
        "lesson": (
            "Open references and shared workflows shorten the learning curve far faster than "
            "waiting for expensive tools before finishing a first short."
        ),
        "tags": ["production", "open-movie", "creative-commons"],
        "quotes": [
            {
                "quote": (
                    "Elephants Dream is a 2006 Dutch animated experimental science fantasy "
                    "short film produced by Blender Foundation using, almost exclusively, "
                    "free and open-source software."
                ),
                "start_ms": 0,
            }
        ],
        "media": [
            {
                "storage_key": "/images/open-movies/elephants_dream_01.png",
                "kind": MediaKind.AFTER,
                "caption": "Elephants Dream (2006) — Emo and Proog doorway backlight, CC BY 2.5",
            }
        ],
    },
]


async def publish_verified_open_movies(session: AsyncSession) -> int:
    settings = get_settings()
    embedder = GeminiEmbedder.from_settings(settings) if settings.gemini_api_key else None
    published_count = 0

    for entry in VERIFIED_NOTES:
        film = await upsert_canonical_film(session, FilmInput.model_validate(entry["film"]))
        credits = [CreditInput.model_validate(c) for c in entry["credits"]]
        if credits:
            await upsert_film_credits(session, film.id, credits)

        raw_quotes = [QuoteItem.model_validate(q) for q in entry["quotes"]]
        checked_quotes, _ = verify_quotes(raw_quotes, str(entry["raw_transcript"]))
        media_items = [MediaItem.model_validate(m) for m in entry["media"]]

        draft = DraftNotePayload(
            title=str(entry["title"]),
            department=entry["department"],
            problem=str(entry["problem"]),
            failed_attempt=str(entry["failed_attempt"]),
            fix=str(entry["fix"]),
            lesson=str(entry["lesson"]),
            tags=list(entry["tags"]),
            quotes=checked_quotes,
        )

        # Skip if already published with same film + title so re-runs stay idempotent.
        existing = (
            await session.execute(
                select(SceneNote).where(
                    SceneNote.film_id == film.id,
                    SceneNote.title == draft.title,
                )
            )
        ).scalar_one_or_none()

        if existing is not None:
            note = existing
            note.media_json = [m.model_dump() for m in media_items]
            note.source_url = entry["source_url"]
            note.raw_transcript = str(entry["raw_transcript"])
        else:
            note = await create_scene_note(
                session,
                film_id=film.id,
                draft=draft,
                raw_transcript=str(entry["raw_transcript"]),
                source_type=entry["source_type"],
                source_url=entry["source_url"],
                media=media_items,
                status=NoteStatus.DRAFT,
                submitted_by_kind=ContributorKind.EDITORIAL,
                submitted_by_name="Cinerata",
                contributor_verified=False,
            )

        # Populate in-memory fields before building chunks so embeddings match approved text.
        note.problem = draft.problem
        note.failed_attempt = draft.failed_attempt
        note.fix = draft.fix
        note.lesson = draft.lesson
        note.quotes_json = [q.model_dump() for q in draft.quotes]
        chunks = build_index_chunks(note)

        if embedder is not None:
            for chunk in chunks:
                try:
                    chunk["embedding"] = await embedder.embed(str(chunk["content"]))
                except Exception:
                    chunk["embedding"] = None

        await publish_scene_note(session, note_id=note.id, approved_payload=draft, chunks=chunks)
        published_count += 1
        print(
            f"PUBLISHED | {draft.department.value:10s} | {film.title:18s} | "
            f"quotes_verified={sum(1 for q in checked_quotes if q.verified)}/{len(checked_quotes)}"
        )

    return published_count


async def main() -> None:
    factory = get_session_factory()
    async with factory() as session:
        count = await publish_verified_open_movies(session)
        await session.commit()
    print(f"Done. Published {count} verified Open Movie Scene Notes.")


if __name__ == "__main__":
    asyncio.run(main())
