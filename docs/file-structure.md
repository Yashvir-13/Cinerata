# File Structure

Short map of the SceneNotes repository.

## Root

- `backend/` — Python 3.12 + FastAPI API, database migrations, intake workflow, search, seed script, and tests.
- `frontend/` — Next.js (App Router, TypeScript) web app with Light and Dark modes, editorial layouts, and Guide pages.
- `evals/` — Search quality and quote verification benchmark scripts and sample fixtures.
- `docs/` — Design specs and implementation plans.
- `.github/workflows/` — Continuous integration checks for backend and frontend.
- `.env.example` — Environment variable template for local setup and deployment.
- `.gitignore` — Ignored secrets, caches, build outputs, local media, and editor files.
- `.editorconfig` / `.gitattributes` — Consistent formatting and line endings across OSes.
- `AGENTS.md` — Project rules covering plain copy, product ethics, UI standards, and engineering principles.
- `README.md` — Project overview, architecture, and setup notes.

## `backend/`

- `app/main.py` — FastAPI app entry point, CORS, and error handling.
- `app/config.py` — Typed settings loaded from environment variables.
- `app/domain/` — Shared `enums/` (one file per enum), `schemas/` (one file per entity/group), and `timestamps.py` (`mm:ss`).
- `app/db/` — SQLAlchemy `models/` (one file per table), Postgres session setup, and canonical repositories (films, people, credits, notes, search index).
- `app/services/` — Narrow provider interfaces and integrations: TMDB lookup, Supabase Storage presigned uploads, cloud transcription, Gemini drafting, deterministic quote verification, and hybrid search (full-text + vector + RRF + optional reranker).
- `app/pipeline/` — 4-step LangGraph intake workflow (`ingest_source` -> `draft_note` -> `verify_quotes` -> `human_review`).
- `app/api/routes/` — REST routes (`lookup`, `uploads`, `notes`, `search`).
- `alembic/versions/` — Database migrations (Postgres + `pgvector`).
- `scripts/` — Idempotent seed script for initial real breakdowns.
- `tests/` — `pytest` unit and integration tests.

## `frontend/`

- `src/app/` — Next.js routes:
  - `/` — Browse and problem search.
  - `/notes/[slug]` — Scene Note breakdown reader with video timestamps, Before/After slider, and sticky technical rail.
  - `/submit` — Intake studio with TMDB Film/People autocomplete, media uploads, and human draft review.
  - `/guide` — Filmmaking Basics hub.
  - `/guide/[topic]` — Dedicated visual topic pages (`directing`, `camera`, `lighting`, `editing`, `sound`, `budget`).
- `src/components/` — Shared chrome, search, reader, and submit components.
- `src/components/guide/` — Shared topic layout and theme-aware SVG/interactive diagrams.
- `src/data/` — Plain-English beginner content for all 6 Guide topics.
- `src/lib/` — Typed API client, shared TypeScript types, and formatting helpers.
- `e2e/` — Playwright end-to-end smoke tests.
- `public/` — Static assets.

## `evals/`

- `metrics.py` — Recall@k, MRR, refusal accuracy, and quote verification rate.
- `run_eval.py` — Runs the benchmark against saved fixtures.
- `fixtures/` — Sample transcripts and search queries (including unanswerable queries).
