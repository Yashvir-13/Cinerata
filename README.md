# Cinerata

A searchable library of short, honest "How We Made This Scene" breakdowns from real filmmakers — structured as **Problem -> What Failed -> How We Fixed It -> Lesson**, linked to exact timestamps in the original clip or interview.

> **Status:** Backend complete (Tasks 1–8, including Supabase Auth JWT guards and offline `evals/` harness). Frontend next.

---

## Core Rules

- **Grounded in real filmmakers' words:** Never invents filmmaker opinions or generates synthetic scripts, scenes, video, or audio.
- **Verified before publishing:** Every quote and timestamp is checked against the original source transcript or audio and approved by a human curator before it goes live.
- **Clear credits & provenance:** Every Scene Note credits the filmmaker, crew, and original source link — and labels who added it (`filmmaker`, `community`, or `editorial`). Filmmaker badges stay unverified until a curator confirms real proof.
- **Plain language:** No hype or buzzwords — just **Film**, **Scene**, **Note**, **Problem**, **Fix**, **Submit**, **Search**, and **Guide**.

---

## Pages

- **`/` — Browse & Search:** Filter by department or budget tier, switch between Editorial, List, and Contact Sheet views, and search practical filmmaking problems with timestamped quotes (or an honest *"No matching scene notes yet."* state).
- **`/notes/[slug]` — Breakdown Page:** Source video embed with clickable timestamps, 4-part breakdown, Before/After split-frame slider, and a sticky technical rail with crew credits and source link.
- **`/submit` — Submit a Scene Note:** Sign in with Supabase Auth; submit an interview link, voice note, or pasted transcript; pick canonical films and crew via TMDB autocomplete (with unlisted indie fallback); upload Before/After stills, BTS photos, or short clips; review and approve before publishing.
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

# 5. Run API server locally
.venv\Scripts\uvicorn.exe app.main:app --reload

# 6. Run offline evaluation harness (from repo root)
backend\.venv\Scripts\python.exe evals\run_eval.py
```

---

## Evaluation Results

*(Offline fixture baseline runs keyword-only with $0 API calls; live Postgres + `pgvector` + Gemini embedding numbers will be recorded after deploying Supabase.)*

| Metric | Offline Fixture Mode (keyword-only) | Live Hybrid (`pgvector` + Gemini) |
| :--- | :---: | :---: |
| Recall@3 | `100.00%` (20 answerable queries) | Pending live DB |
| MRR | `1.0000` | Pending live DB |
| Refusal Accuracy | `100.00%` (5 unanswerable + 20 answerable) | Pending live DB |
| Quote Verification Rate | `80.00%` (8 valid, 2 bad caught) | Pending live transcripts |
| Verifier Label Accuracy | `100.00%` (10 fixture excerpts) | Pending live transcripts |

---

## Backend API Overview

- **Public:** `GET /health`, `GET /api/notes`, `GET /api/notes/{slug}`, `GET /api/search`, `GET /api/lookup/films`, `GET /api/lookup/people`, `GET /api/lookup/films/{tmdb_id}/credits`, `GET /api/films/{id}`, `GET /api/people/{id}`
- **Signed-in (`Supabase Auth`):** `POST /api/uploads/presign`, `POST /api/submissions`, `GET /api/notes/id/{note_id}/draft`
- **Curator / Admin (`profiles.role`):** `POST /api/notes/id/{note_id}/approve`, `POST /api/notes/id/{note_id}/verify-contributor`

---

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.

---

## License

MIT — see [LICENSE](LICENSE).
