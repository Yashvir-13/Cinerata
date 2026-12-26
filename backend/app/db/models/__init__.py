"""SQLAlchemy ORM model barrel for Alembic metadata discovery."""

from app.db.models.base import Base
from app.db.models.community import NoteCorrection, NoteDailyStat, SavedNote, StudiedNote
from app.db.models.film import Film
from app.db.models.film_credit import FilmCredit
from app.db.models.note_search_index import NoteSearchIndex
from app.db.models.person import Person
from app.db.models.profile import Profile
from app.db.models.scene_note import SceneNote

__all__ = [
    "Base",
    "Film",
    "FilmCredit",
    "NoteCorrection",
    "NoteDailyStat",
    "NoteSearchIndex",
    "Person",
    "Profile",
    "SavedNote",
    "SceneNote",
    "StudiedNote",
]
