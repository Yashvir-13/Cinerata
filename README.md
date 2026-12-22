# SceneNotes

A searchable library of short, honest "How We Made This Scene" breakdowns from real filmmakers — structured as **Problem -> What Failed -> How We Fixed It -> Lesson**, linked to exact timestamps in the original clip or interview.

> **Status:** Workspace scaffolded. Design spec and implementation plans are locked under `docs/superpowers/`.

---

## Core Rules

- **Grounded in real filmmakers' words:** Never invents filmmaker opinions or generates synthetic scripts, scenes, video, or audio.
- **Verified before publishing:** Every quote and timestamp is checked against the original source transcript or audio and approved by a human before it goes live.
- **Clear credits:** Every Scene Note credits the filmmaker, crew, and original source video or interview with links back.
- **Plain language:** No hype or buzzwords — just **Film**, **Scene**, **Note**, **Problem**, **Fix**, **Submit**, **Search**, and **Guide**.

---

## Pages

- **`/` — Browse & Search:** Filter by department or budget tier, switch between Editorial, List, and Contact Sheet views, and search practical filmmaking problems with timestamped quotes (or an honest *"No matching scene notes yet."* state).
- **`/notes/[slug]` — Breakdown Page:** Source video embed with clickable timestamps, 4-part breakdown, Before/After split-frame slider, and a sticky technical rail with crew credits and source link.
- **`/submit` — Submit a Scene Note:** Submit an interview link, voice note, or pasted transcript; pick canonical films and crew via TMDB autocomplete (with unlisted indie fallback); upload Before/After stills, BTS photos, or short clips; review and approve the draft before publishing.
- **`/guide` — Filmmaking Basics:** Index hub linking to 6 dedicated visual topic pages (`/guide/directing`, `/guide/camera`, `/guide/lighting`, `/guide/editing`, `/guide/sound`, `/guide/budget`).

---

## Stack & Architecture

| Layer | Technology |
| :--- | :--- |
| Frontend | Next.js (App Router, TypeScript), Tailwind CSS, `shadcn/ui`, `motion`, `lucide-react` |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 + Alembic |
| Database & Search | Supabase Postgres + `pgvector` (full-text + vector + RRF + optional reranker) |
| File Uploads | Supabase Storage (behind a swappable `StorageProtocol` interface) |
| Intake Workflow | 4-step LangGraph flow (`ingest_source` -> `draft_note` -> `verify_quotes` -> `human_review`) |
| Film & Crew Lookup | TMDB API + local canonical database deduplication |
| Transcription & Drafting | Deepgram / Groq Whisper + Gemini API (cloud-only, no local GPU required) |
| Tracing & Evals | Langfuse Cloud + `pytest` + `evals/` benchmark harness |

### Consistency & Failure Trade-offs (CAP)

- **Strong consistency (Postgres / CP):** Notes, crew credits, quote verification records, human approvals, and LangGraph checkpoints are stored transactionally in Postgres.
- **Graceful availability (External APIs / AP):** Rate limits or outages on TMDB, transcription, drafting, or reranking use bounded retries, fall back to local matches or RRF order, and keep raw submissions saved safely as drafts.

### Budget & Hardware

Designed to stay within **$0–$20/mo** using free tiers and student developer credits, with all heavy compute offloaded to cloud APIs (no local GPU required).

---

## Directory Layout

See [docs/file-structure.md](docs/file-structure.md) for the full map.

```text
SceneNotes/
├── backend/       # Python 3.12 + FastAPI service, Alembic migrations, seed script, pytest tests
├── frontend/      # Next.js App Router web app and Playwright E2E smoke tests
├── evals/         # Quote verification and search evaluation harness + fixtures
├── docs/          # Design specs, implementation plans, and file map
├── .github/       # CI workflows
├── .env.example   # Environment variable template
├── .gitignore
├── AGENTS.md      # Project voice, ethics, UI, and engineering rules
└── README.md
```

---

## Planning Docs

- [Design Spec](docs/superpowers/specs/2026-12-22-scenenotes-design.md)
- [Backend Implementation Plan](docs/superpowers/plans/2026-12-22-scenenotes-backend.md)
- [Frontend Implementation Plan](docs/superpowers/plans/2026-12-22-scenenotes-frontend.md)

---

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.

---

## License

MIT — see [LICENSE](LICENSE).

