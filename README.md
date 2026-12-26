# Cinerata

A searchable library of short, honest "How We Made This Scene" breakdowns from real filmmakers — structured as **Problem -> What Failed -> How We Fixed It -> Lesson**, linked to exact timestamps in the original clip or interview.

> **Status:** Full-stack build complete and live against Supabase Postgres (`pgvector` + Gemini + reranker + `AsyncPostgresSaver` checkpoints + Langfuse tracing).

---

## Core Rules

- **Grounded in real filmmakers' words:** Never invents filmmaker opinions or generates synthetic scripts, scenes, video, or audio.
- **Verified before publishing:** Every quote and timestamp is checked against the original source transcript or audio and approved by a human curator before it goes live.
- **Clear credits & provenance:** Every Scene Note credits the filmmaker, crew, and original source link — and labels who added it (`filmmaker`, `community`, or `editorial`). Filmmaker badges stay unverified until a curator confirms real proof.
- **Plain language:** No hype or buzzwords — just **Film**, **Scene**, **Note**, **Problem**, **Fix**, **Submit**, **Search**, and **Guide**.

---

## Pages

- **`/` — Browse & Search:** Manual Featured Spotlight Carousel (native `16:9` TMDB backdrops, no auto-advance), slim search bar, *Latest Notes*, *Explore by Craft*, *Low Budget Notes*, and full filterable Archive (`Editorial` / `List` / `Contact Sheet` + `Sort` + `Load more`), plus a header **`⌘K`** Search dialog.
- **`/films` & `/films/[id]` — Films Directory & Detail:** Uncropped `2:3` TMDB poster grid, film backdrop header, crew credits, and matching Scene Notes.
- **`/people` & `/people/[id]` — Crew Directory & Detail:** Credited filmmakers with headshots or initials monograms, primary roles, films, and notes.
- **`/notes/[slug]` — Breakdown Page:** Source video embed or clean Article Source Card (`Read original interview ↗`), quote-first breakdown with **`Copy quote`** buttons, reading time & updated date, Before/After slider, sticky technical rail, and **Previous / Next Scene Note** links.
- **`/submit` & `/drafts/[id]` — Submit & Review:** Sign in with Supabase Auth; submit an official YouTube interview link (auto-fetches timestamped captions via `youtube-transcript-api`), voice note (Groq Whisper via `download_object`), or pasted transcript; **`Retry draft`** support; review and approve before publishing.
- **`/guide` — Filmmaking Basics:** Index hub linking to 6 dedicated visual topic pages (`/guide/directing`, `/guide/camera`, `/guide/lighting`, `/guide/editing`, `/guide/sound`, `/guide/budget`).

---

## Stack & Architecture

| Layer | Technology |
| :--- | :--- |
| Frontend | Next.js (App Router, TypeScript), Tailwind CSS, `shadcn/ui`, `motion`, `lucide-react` |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0 + Alembic |
| Database & Search | Supabase Postgres + `pgvector` (full-text + 768-dim vector + RRF + optional reranker) |
| Auth & Roles | Supabase Auth (ES256/RS256 JWKS or HS256) + Postgres `profiles` table with RLS |
| File Uploads | Supabase Storage (behind a swappable `StorageProtocol` interface) |
| Intake Workflow | 4-step LangGraph flow (`ingest_source` -> `draft_note` -> `verify_quotes` -> `human_review`) |
| Film & Crew Lookup | TMDB API + local canonical database deduplication |
| Transcription & Drafting | Deepgram / Groq Whisper + Gemini API (cloud-only, no local GPU required) |
| Tracing & Evals | Langfuse Cloud (optional) + `pytest` + `evals/` benchmark harness |

### Consistency & Failure Trade-offs (CAP)

- **Strong consistency (Postgres / CP):** Notes, crew credits, quote verification records, provenance, `profiles` roles, human approvals, and LangGraph checkpoints are stored transactionally in Postgres.
- **Graceful availability (External APIs / AP):** Rate limits or outages on TMDB, Storage, transcription, Gemini, embeddings, or reranking use bounded retries, fall back to local matches / keyword search / RRF order, and keep raw submissions saved safely as drafts.

---

## Local Setup & Commands

```powershell
# 1. Copy environment template and fill in keys you need
Copy-Item .env.example .env

# 2. Install backend dependencies (inside backend/)
Set-Location backend
uv sync --extra dev

# 3. Run database migrations (against your Supabase Postgres URL)
.venv\Scripts\alembic.exe upgrade head

# 4. Run lint, strict typecheck, and tests
.venv\Scripts\ruff.exe check .
.venv\Scripts\mypy.exe
.venv\Scripts\pytest.exe -v

# 5. Run API server locally (use run_dev.py on Windows so AsyncPostgresSaver stays active)
.venv\Scripts\python.exe run_dev.py

# 6. Run offline evaluation harness (from repo root)
backend\.venv\Scripts\python.exe evals\run_eval.py
```

---

## Evaluation Results

*(Live numbers measured on 8 published Scene Notes in Supabase Postgres with `pgvector`, Gemini 768-dim embeddings, `min_score = 0.62`, and reranker enabled via `evals/run_live_eval.py`.)*

| Metric | Offline Fixture Mode (keyword-only) | Live Hybrid (`pgvector` + Gemini + reranker) |
| :--- | :---: | :---: |
| Recall@3 | `100.00%` (20 answerable queries) | `100.00%` (8 answerable queries) |
| MRR | `1.0000` | `1.0000` |
| Refusal Accuracy | `100.00%` (5 unanswerable + 20 answerable) | `100.00%` (4 unanswerable + 8 answerable) |
| Quote Verification Rate | `80.00%` (8 valid, 2 bad caught) | `100.00%` (15/15 real verbatim quotes) |
| Verifier Label Accuracy | `100.00%` (10 fixture excerpts) | — |

---

## Backend API Overview

- **Public:** `GET /health`, `GET /ready`, `GET /api/departments`, `GET /api/notes`, `GET /api/notes/{slug}`, `GET /api/search`, `GET /api/lookup/films`, `GET /api/lookup/people`, `GET /api/lookup/films/{tmdb_id}/credits`, `GET /api/films`, `GET /api/films/{id}`, `GET /api/people`, `GET /api/people/{id}`
- **Signed-in (`Supabase Auth`):** `GET /api/me`, `GET /api/notes/mine`, `POST /api/uploads/presign`, `POST /api/submissions`, `GET /api/notes/id/{note_id}/draft`, `PATCH /api/notes/id/{note_id}`, `POST /api/notes/id/{note_id}/retry-draft`, `POST /api/notes/id/{note_id}/submit-for-review`, `DELETE /api/notes/id/{note_id}`
- **Curator / Admin (`profiles.role`):** `GET /api/queue`, `POST /api/notes/id/{note_id}/approve`, `POST /api/notes/id/{note_id}/unpublish`, `POST /api/notes/id/{note_id}/verify-contributor`

---

## Attribution

This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.

---

## License

MIT — see [LICENSE](LICENSE).
