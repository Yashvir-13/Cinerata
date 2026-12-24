# Cinerata Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Python/FastAPI backend for Cinerata — canonical Film/People TMDB lookup, presigned Supabase Storage media & voice-note uploads, a 4-step `LangGraph` intake workflow with quote verification and human approval pause, hybrid keyword + vector problem search with optional reranking and honest refusal, seed script for 15–20 real breakdowns, evaluation harness, and CI.

**Architecture:** One `FastAPI` service backed by `Supabase Postgres + pgvector` (CP strong consistency for films, people, credits, scene notes, approvals, search chunks, and `LangGraph` checkpoints) and `Supabase Storage` (same project, behind `StorageProtocol` so Cloudflare R2 is a 1-file swap later). External providers (TMDB, Deepgram/Groq Whisper, Gemini API, Cohere/Jina Reranker) sit behind narrow `Protocol` interfaces so they swap cleanly and degrade gracefully (AP retries + saved draft state) on rate limits or outages.

**Tech Stack:** Python 3.12, FastAPI, Pydantic v2, `pydantic-settings`, SQLAlchemy 2.0 + Alembic, Supabase (Postgres + `pgvector` + Storage), `LangGraph` (`AsyncPostgresSaver`), `httpx`, Deepgram/Groq Whisper API, Gemini API, optional Cohere/Jina Reranker API, Langfuse, `pytest`, GitHub Actions.

**Spec:** [2026-12-22-cinerata-design.md](../../specs/2026-12-22-cinerata-design.md)
**Companion Plan:** [2026-12-22-cinerata-frontend.md](./2026-12-22-cinerata-frontend.md)

## Global Constraints

- **Voice & copy:** Plain, direct filmmaking wording in all error messages and API status text. Zero AI hype or jargon.
- **Grounded & non-generative:** Never invent filmmaker quotes; every quote must be checked against `raw_transcript` and approved by a human before publishing.
- **Canonical entities:** `films.tmdb_id` and `people.tmdb_person_id` are `UNIQUE`; unlisted indie entries deduplicate via case-insensitive normalized match before inserting.
- **TMDB terms:** Attribute TMDB in app/README (free non-commercial tier).
- **Cloud-offloaded compute:** Zero local GPU/ML models; `$0–$20/mo` running cost target.
- **Upload limits:** Images (`image/jpeg`, `image/png`, `image/webp`) `<= 15 MB`; short clips/voice notes (`video/mp4`, `video/quicktime`, `audio/mpeg`, `audio/wav`, `audio/mp4`, `audio/webm`) `<= 50 MB`.

## Review Focus

1. **Duplicate unlisted films/people (`"harbor line"` vs `"Harbor Line (2024)"`)** — Lookup & upsert must reuse existing canonical rows rather than creating near-duplicate entities. *(Pinned in Task 2 & Task 3.)*
2. **Hallucinated or slightly paraphrased quotes from Gemini** — `verify_quotes` must catch invented quotes, accept harmless punctuation/whitespace differences, retry drafting at most once, and mark unresolved quotes `verified: false`. *(Pinned in Task 5.)*
3. **Unanswerable or noisy problem search queries** — Hybrid search must return `results: []` with `"No matching scene notes yet."` instead of low-relevance filler. *(Pinned in Task 6.)*
4. **External API HTTP 429 / outage (TMDB, transcription, Gemini)** — Return local DB matches on TMDB failure, and persist raw submission safely as `status: "draft"` with a clear plain-English retry message when transcription or drafting fails. *(Pinned in Tasks 3 & 5.)*
5. **Bad uploads or private/unreadable interview URLs** — Reject disallowed MIME types/oversized files before presigning, and return a clear fallback message asking for pasted text or voice upload when a URL cannot be read. *(Pinned in Tasks 4 & 5.)*

## File Structure

- `backend/pyproject.toml`, `.env.example` — Dependencies and env template.
- `backend/app/config.py`, `backend/app/domain/{enums,schemas,timestamps}.py` — Config, enums, Pydantic contracts, timestamp helpers.
- `backend/app/db/{models,session,repositories}.py`, `backend/alembic/` — Postgres+`pgvector` schema, migration, canonical upserts & note persistence.
- `backend/app/services/{providers,tmdb,storage,transcription,gemini_drafter,quote_verifier,search}.py` — Single-responsibility services.
- `backend/app/pipeline/{state,graph}.py` — 4-step `LangGraph` intake (`ingest_source → draft_note → verify_quotes → human_review`).
- `backend/app/main.py`, `backend/app/api/routes/{lookup,uploads,notes,search}.py` — FastAPI REST routes.
- `backend/scripts/seed_notes.py` — Seeds 15–20 public credited breakdowns from `evals/seed_data.json` (real links & attributions).
- `evals/{metrics.py,run_eval.py,fixtures/}` — Quote verification & search quality benchmark.
- `.github/workflows/ci.yml` — Automated backend tests + frontend check.

---

### Task 1: Backend Scaffold, Config, Enums, Timestamps & Schemas

**Files:**
- Create: `backend/pyproject.toml`
- Create: `.env.example`
- Create: `backend/app/__init__.py`
- Create: `backend/app/config.py`
- Create: `backend/app/domain/enums.py`
- Create: `backend/app/domain/timestamps.py`
- Create: `backend/app/domain/schemas.py`
- Test: `backend/tests/test_domain.py`

**Interfaces:**
- Produces: `Department` (`directing|editing|sound|lighting|camera|budget`), `BudgetTier` (`no_budget|low|indie|studio`), `CreditRole` (`director|editor|cinematographer|sound|cast|other`), `SourceType` (`url|audio|text`), `MediaKind` (`before|after|bts|clip`), `NoteStatus` (`draft|in_review|published`), `ChunkKind` (`problem|failed_attempt|fix|lesson|quote`); `ms_to_mmss(ms: int) -> str`, `mmss_to_ms(value: str) -> int`; Pydantic models `QuoteItem`, `MediaItem`, `CreditInput`, `FilmInput`, `DraftNotePayload`, `SubmissionRequest`, `NoteDetailOut`, `SearchResultItem`, `SearchResponse`.

- [ ] **Step 1: Write failing tests in `backend/tests/test_domain.py`**
  - Verify `ms_to_mmss(134_000) == "02:14"`, `ms_to_mmss(3_725_000) == "1:02:05"`, `mmss_to_ms("04:38") == 278_000`, and negative/malformed inputs raise `ValueError`.
  - Verify `DraftNotePayload` rejects empty `problem`, `failed_attempt`, `fix`, or `lesson`.
  - Verify `MediaItem` rejects negative `start_ms` or invalid `kind`.
- [ ] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_domain.py -v`
  - Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Create `pyproject.toml`, `.env.example`, `config.py`, `enums.py`, `timestamps.py`, and `schemas.py`**
- [ ] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_domain.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Run: `git add backend/pyproject.toml .env.example backend/app backend/tests/test_domain.py; git commit -m "feat(backend): add config, domain enums, timestamps, and schemas"`

---

### Task 2: Database Models, Alembic Migration & Canonical Repositories

**Files:**
- Create: `backend/app/db/models.py`
- Create: `backend/app/db/session.py`
- Create: `backend/app/db/repositories.py`
- Create: `backend/alembic.ini`
- Create: `backend/alembic/env.py`
- Create: `backend/alembic/versions/0001_initial_schema.py`
- Test: `backend/tests/test_repositories.py`

**Interfaces:**
- Consumes: `enums.py`, `schemas.py`, `config.py`.
- Produces: ORM models `Film`, `Person`, `FilmCredit`, `SceneNote`, `NoteSearchIndex` matching spec Section 5 (`UNIQUE` on `films.tmdb_id`, `people.tmdb_person_id`, `scene_notes.slug`; `vector(768)` + `tsvector` on `note_search_index`); repository helpers `normalize_name(text: str) -> str`, `upsert_canonical_film(session, film: FilmInput) -> Film`, `upsert_canonical_person(session, name: str, tmdb_person_id: int | None, profile_url: str | None) -> Person`, `create_scene_note(...)`, `publish_scene_note(session, note_id, approved_payload, chunks)`, `list_published_notes(...)`.

- [ ] **Step 1: Write failing tests in `backend/tests/test_repositories.py`**
  - Verify `upsert_canonical_film` reuses the same row when called twice with identical `tmdb_id`.
  - Verify unlisted deduplication *(Review Focus #1)*: calling `upsert_canonical_film` with `"Harbor Line"` (`2024`) and `"  harbor line  "` (`2024`) returns one row; same for `upsert_canonical_person("Chris Nolan", None)` vs `"chris nolan"`.
  - Verify `publish_scene_note` updates `status="published"`, sets `published_at`, replaces `note_search_index` rows atomically, and generates unique slugs.
- [ ] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_repositories.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement ORM models, Alembic migration (`CREATE EXTENSION IF NOT EXISTS vector`), session factory, and ACID repositories (SQLite-compatible test fallback skipping Postgres-only `tsvector`/GIN index)**
- [ ] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_repositories.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Run: `git add backend/app/db backend/alembic.ini backend/alembic backend/tests/test_repositories.py; git commit -m "feat(backend): add canonical schema, migration, and repositories"`

---

### Task 3: TMDB + Local Autocomplete Lookup Service

**Files:**
- Create: `backend/app/services/providers.py`
- Create: `backend/app/services/tmdb.py`
- Test: `backend/tests/test_tmdb_lookup.py`

**Interfaces:**
- Consumes: `repositories.py` (`Film`, `Person`), `CreditRole`, `Settings`.
- Produces: Protocols (`TranscriberProtocol`, `DrafterProtocol`, `EmbedderProtocol`, `StorageProtocol`, `LookupProtocol`) in `providers.py`; `MergedLookupService` with `search_films(session, q: str) -> list[dict]`, `search_people(session, q: str) -> list[dict]`, `get_film_credits(tmdb_id: int) -> list[dict]` (local matches returned first, deduplicated against TMDB results by `tmdb_id` / `tmdb_person_id`).

- [ ] **Step 1: Write failing tests in `backend/tests/test_tmdb_lookup.py`**
  - Verify `search_films` merges a local film row with mocked TMDB results without duplicating the matching `tmdb_id`.
  - Verify `get_film_credits` maps TMDB jobs (`Director` → `director`, `Director of Photography` → `cinematographer`, `Editor` → `editor`, `Sound Designer` / `Sound` → `sound`, cast → `cast`).
  - Verify graceful outage *(Review Focus #4)*: mock TMDB returning HTTP 429/503; assert `search_films` and `search_people` still return matching local DB rows and `source_warning: "TMDB temporarily unavailable"` without crashing.
- [ ] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_tmdb_lookup.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `providers.py` and `tmdb.py` with `httpx.AsyncClient`, short in-memory TTL cache (5 min), and bounded retry (`max_retries=2`)**
- [ ] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_tmdb_lookup.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Run: `git add backend/app/services/providers.py backend/app/services/tmdb.py backend/tests/test_tmdb_lookup.py; git commit -m "feat(backend): add merged local and TMDB autocomplete lookup service"`

---

### Task 4: Presigned Supabase Storage Uploads & Media Validation

**Files:**
- Create: `backend/app/services/storage.py`
- Test: `backend/tests/test_storage.py`

**Interfaces:**
- Consumes: `Settings` (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_STORAGE_BUCKET`), `StorageProtocol`.
- Produces: `validate_presign_request(filename: str, content_type: str, size_bytes: int, purpose: str) -> None`; `SupabaseStorageService.presign_put(key, content_type, expires_s=600) -> str` and `public_url(key) -> str` (implements `StorageProtocol`, so Cloudflare R2 can drop in later without touching routes or frontend).

- [x] **Step 1: Write failing tests in `backend/tests/test_storage.py`**
  - Verify allowed image/clip/audio MIME types generate safe UUID-based object keys (no user-supplied path segments).
  - Verify bad uploads *(Review Focus #5)*: reject `image` > `15 MB`, `clip`/`voice_note` > `50 MB`, disallowed MIME (`application/x-msdownload`, `text/html`), and filenames containing `../`.
- [x] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_storage.py -v`
  - Expected: FAIL.
- [x] **Step 3: Implement `storage.py` using Supabase Storage signed upload URL API (`httpx.AsyncClient` injection for clean testing)**
- [x] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_storage.py -v`
  - Expected: PASS.
- [x] **Step 5: Commit**
  - Run: `git add backend/app/services/storage.py backend/tests/test_storage.py; git commit -m "feat(backend): add validated presigned Supabase Storage upload service"`

---

### Task 5: Cloud Transcription, Gemini Drafter, Quote Verifier & 4-Step LangGraph Intake

**Files:**
- Create: `backend/app/services/transcription.py`
- Create: `backend/app/services/gemini_drafter.py`
- Create: `backend/app/services/quote_verifier.py`
- Create: `backend/app/pipeline/state.py`
- Create: `backend/app/pipeline/graph.py`
- Test: `backend/tests/test_quote_verifier_and_pipeline.py`

**Interfaces:**
- Consumes: `providers.py`, `DraftNotePayload`, `QuoteItem`, `SourceType`.
- Produces: `verify_quotes(quotes: list[QuoteItem], raw_transcript: str) -> tuple[list[QuoteItem], list[str]]`; `CloudTranscriber`, `GeminiNoteDrafter`; `build_intake_graph(deps, checkpointer) -> CompiledStateGraph` with exact 4 nodes: `ingest_source`, `draft_note`, `verify_quotes`, `human_review` (`langgraph.types.interrupt`).

- [x] **Step 1: Write failing tests in `backend/tests/test_quote_verifier_and_pipeline.py`**
  - Verify quote normalization *(Review Focus #2)*: matches exact quote and quote differing only by punctuation/casing/extra spaces; flags fabricated quote `verified=False` and returns it in `mismatched`.
  - Verify graph pauses at `human_review` (`MemorySaver`), retries `draft_note` **at most once** when quotes fail verification, preserves `verified=False` for human inspection, and resumes to publish without re-transcribing.
  - Verify unreadable URL *(Review Focus #5)* and HTTP 429 from transcription/Gemini *(Review Focus #4)* save raw input as `status="draft"` with a plain-English retry message (`"Could not read this link. Paste the transcript or upload a short voice note instead."`).
- [x] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_quote_verifier_and_pipeline.py -v`
  - Expected: FAIL.
- [x] **Step 3: Implement `quote_verifier.py`, `transcription.py` (URL caption fetch fallback + Deepgram/Groq Whisper), `gemini_drafter.py` (strict JSON/Pydantic output + optional Langfuse callback), `state.py`, and `graph.py`**
- [x] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_quote_verifier_and_pipeline.py -v`
  - Expected: PASS.
- [x] **Step 5: Commit**
  - Run: `git add backend/app/services/transcription.py backend/app/services/gemini_drafter.py backend/app/services/quote_verifier.py backend/app/pipeline backend/tests/test_quote_verifier_and_pipeline.py; git commit -m "feat(backend): add quote verifier and 4-step LangGraph intake workflow"`

---

### Task 6: Hybrid Problem Search (`tsvector` + `pgvector` + RRF + Optional Reranker + Refusal)

**Files:**
- Create: `backend/app/services/search.py`
- Test: `backend/tests/test_search.py`

**Interfaces:**
- Consumes: `NoteSearchIndex`, `EmbedderProtocol`, optional `RerankerProtocol`, `SearchResultItem`, `SearchResponse`.
- Produces: `reciprocal_rank_fusion(keyword_ids: list[UUID], vector_ids: list[UUID], k: int = 60) -> list[tuple[UUID, float]]`; `build_index_chunks(note: SceneNote) -> list[dict]`; `OptionalApiReranker` (Cohere/Jina REST adapter with graceful fallback); `hybrid_search(session, embedder, q: str, reranker=None, department=None, budget_tier=None, limit=10, min_score=...) -> SearchResponse`.

- [x] **Step 1: Write failing tests in `backend/tests/test_search.py`**
  - Verify `reciprocal_rank_fusion` ranks chunks appearing in both keyword and vector lists ahead of single-list hits.
  - Verify `hybrid_search` applies `reranker` when provided and falls back cleanly to RRF order when `reranker` raises/returns HTTP 429.
  - Verify `hybrid_search` returns the best supporting quote and `start_ms` timestamp for matching notes.
  - Verify honest refusal *(Review Focus #3)*: query below `min_score` returns `results == []` and `message == "No matching scene notes yet."`.
- [x] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_search.py -v`
  - Expected: FAIL.
- [x] **Step 3: Implement `search.py` with Postgres `plainto_tsquery` + `pgvector` `<=>` cosine distance + optional reranker step (plus clean Python cosine fallback for SQLite unit tests). Note: pass `output_dimensionality=768` when calling Gemini `gemini-embedding-001` so vectors match `Vector(768)` in Postgres.**
- [x] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_search.py -v`
  - Expected: PASS.
- [x] **Step 5: Commit**
  - Run: `git add backend/app/services/search.py backend/tests/test_search.py; git commit -m "feat(backend): add hybrid RRF search, optional reranker, and refusal"`

---

### Task 7: FastAPI REST API Routes & Seed Script

**Files:**
- Create: `backend/app/main.py`
- Create: `backend/app/api/routes/lookup.py`
- Create: `backend/app/api/routes/uploads.py`
- Create: `backend/app/api/routes/notes.py`
- Create: `backend/app/api/routes/search.py`
- Create: `backend/scripts/seed_notes.py`
- Create: `evals/seed_data.json`
- Test: `backend/tests/test_api.py`

**Interfaces:**
- Consumes: Repositories (Task 2), TMDB lookup (Task 3), storage (Task 4), graph (Task 5), hybrid search (Task 6).
- Produces: `/health`, `/api/lookup/films`, `/api/lookup/people`, `/api/lookup/films/{tmdb_id}/credits`, `/api/uploads/presign`, `/api/submissions`, `/api/notes`, `/api/notes/{slug}`, `/api/notes/id/{note_id}/draft`, `/api/notes/id/{note_id}/approve`, `/api/search`, `/api/films/{id}`, `/api/people/{id}`.

- [x] **Step 1: Write failing tests in `backend/tests/test_api.py`**
  - Verify `/health`, lookup endpoints, presign validation, submission → draft → approve → published note retrieval, and `/api/search` empty-result refusal payload.
- [x] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_api.py -v`
  - Expected: FAIL.
- [x] **Step 3: Implement FastAPI app (CORS, plain-English error handler) and `scripts/seed_notes.py` (idempotent seed of 15–20 real credited public breakdowns from `evals/seed_data.json` with source links)**
- [x] **Step 4: Run test to verify pass**
  - Run: `pytest backend/tests/test_api.py -v`
  - Expected: PASS.
- [x] **Step 5: Commit**
  - Run: `git add backend/app/main.py backend/app/api backend/scripts evals/seed_data.json backend/tests/test_api.py; git commit -m "feat(backend): add FastAPI routes and idempotent seed script"`

---

### Task 7b: Supabase Auth JWT Verification & Curator Guard

- [x] **Why:** Keep `/`, `/notes/[slug]`, `/search`, and `/guide` 100% public while requiring Supabase Auth sign-in for `/submit` and `curator`/`admin` role (from Postgres `profiles`, **never** `user_metadata`) for `/approve` and filmmaker identity claim verification.
- [x] **Scope:** `UserRole`, `Profile` model + RLS migration `0003_profiles_auth.py`, `SupabaseJwtVerifier` (HS256 + JWKS), `get_current_user` / `require_curator`, `POST /api/notes/id/{note_id}/verify-contributor`, and unit tests in `tests/test_auth.py`.

---

### Task 8: Eval Harness (`evals/`), CI Workflow & README

**Files:**
- Create: `evals/metrics.py`
- Create: `evals/run_eval.py`
- Create: `evals/fixtures/search_queries.json` (20 answerable + 5 unanswerable filmmaking questions)
- Create: `evals/fixtures/transcripts.json` (10 sample interview excerpts)
- Create: `.github/workflows/ci.yml`
- Create: `README.md`
- Test: `backend/tests/test_eval_metrics.py`

**Interfaces:**
- Consumes: `quote_verifier.py` (Task 5), `search.py` (Task 6).
- Produces: `recall_at_k`, `mean_reciprocal_rank`, `refusal_accuracy`, `quote_verification_rate`; CI running `pytest` on every PR; clean `README.md` documenting architecture, TMDB attribution, env setup, and a labeled results table ready for live eval output.

- [ ] **Step 1: Write failing tests in `backend/tests/test_eval_metrics.py`**
  - Verify exact float outputs for `recall_at_k(k=3)`, `mean_reciprocal_rank`, `refusal_accuracy`, and `quote_verification_rate`.
- [ ] **Step 2: Run test to verify failure**
  - Run: `pytest backend/tests/test_eval_metrics.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `evals/metrics.py`, `evals/run_eval.py`, fixture JSONs, `.github/workflows/ci.yml`, and `README.md`**
- [ ] **Step 4: Run full backend suite**
  - Run: `pytest backend/tests -v`
  - Expected: PASS across all modules.
- [ ] **Step 5: Commit**
  - Run: `git add evals .github README.md backend/tests/test_eval_metrics.py; git commit -m "feat(backend): add eval harness, CI workflow, and README"`
