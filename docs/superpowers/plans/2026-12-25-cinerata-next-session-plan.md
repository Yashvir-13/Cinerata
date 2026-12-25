# Cinerata — Next Session Master Plan (Stitch Redesign + Production AI Pipeline)

> **Status:** Ready for execution in a **new chat** (start with **Part A: Stitch Design Pass** before editing frontend code).  
> **Companion Specs:** [2026-12-22-cinerata-design.md](../specs/2026-12-22-cinerata-design.md) · [AGENTS.md](../../../AGENTS.md)

## Goal Description

Turn Cinerata from a working local build into a cohesive, editorial-grade filmmaking publication **and** a genuinely end-to-end production AI engineering showcase:

1. **Redesign the front page & key surfaces in Stitch first** (explicitly enforcing Cinerata's plain-language, zero-AI-jargon, zero-`[01]`/`[02]` rules) so `/` feels like a curated cinema magazine (*MUBI Notebook* / *Criterion Current*) rather than a uniform card grid.
2. **Fix the 3 live AI pipeline gaps** so `/submit` works end-to-end for **all 3 input modes** (not just `Paste Transcript`), survives restarts, and logs real Langfuse traces/costs.
3. **Remove hardcoded per-article SVGs (`note-diagrams.tsx`)** — keep diagrams strictly on `/guide` (universal textbook basics); real Scene Notes display only verified media (official embeds, unaltered TMDB backdrops/posters, or contributor-uploaded stills/sketches).
4. **Upgrade legal visual framing** using native `16:9` TMDB **backdrops** (`w1280` / `w780`) on Spotlight Hero & widescreen cards, and uncropped `2:3` TMDB **posters** on Film pages — zero awkward empty side margins, zero blurred derivatives.
5. **Run live `evals/` metrics** (hybrid `pgvector` + Gemini + Jina reranker) and record real numbers in `README.md`.

---

## Locked-In Design & Technical Decisions

| Area | Decision |
| :--- | :--- |
| **Workflow Order** | **Stitch design pass first** → approve designs → backend pipeline fixes → frontend build matching Stitch → live evals + verification |
| **Homepage (`/`)** | Editorial magazine front page: **manual Featured Spotlight Carousel** (3–4 curated notes, Prev/Next, dots, keyboard arrows, swipe — NO auto-advance) → slim **Search bar** → distinct shelves (**Latest Notes**, **Explore by Craft**, **Low Budget Notes**) → full filterable **Archive** (`Editorial` / `List` / `Contact Sheet` + `Dept` / `Budget` / `Sort` / `Load more`) |
| **Article Source Card** | Replace the error-looking *"This source cannot be embedded directly inside the page"* box on article-backed notes with a clean editorial **Source Card** (TMDB backdrop/poster + publication name + `Read original interview ↗`) |
| **Per-Article Diagrams** | **Remove** `frontend/src/components/note-diagrams.tsx` and stop assigning hardcoded `diagram_key` SVGs to specific films. Keep interactive diagrams **only on `/guide`** for universal filmmaking basics |
| **TMDB Visuals ($0, legal)** | Fetch and store native **`16:9` `backdrop_url`** alongside **`2:3` `poster_url`**. Display both unaltered/uncropped (no blurred duplicate backdrop copies), keep official TMDB badge/logo + exact disclaimer in footer, stay strictly **non-commercial**, respect 6-month cache limit, no AI/ML training |
| **Global Search & Directories** | Quiet **Search icon (`⌘K`)** in header opening a `cmdk` dialog (searches notes + films + crew + honest *"No matching notes yet"* with *"Submit this question"* CTA). Add lightweight **`/films`** and **`/people`** directory pages linked from the footer & homepage (keep top nav quiet: `Browse`, `Submit`, `Guide`, `Search` icon, Theme, Account/Sign in) |
| **Reading UX Polish** | **Copy-quote** button (copies quote + speaker + publication + link), **Previous / Next Scene Note** links at bottom of `/notes/[slug]`, **reading time estimate + updated date** in note header/rail |
| **YouTube Captions** | Install **`youtube-transcript-api`** (`$0`, pure Python) and wire `caption_fetcher` in `deps.py` so official YouTube interviews pull `[MM:SS]` timestamped transcripts automatically. Do **not** scrape copyrighted HTML articles |
| **Voice Note Transcription** | Add `download_object(key)` to `SupabaseStorageService` and wire `audio_fetcher` in `deps.py` so uploaded `.mp3`/`.wav`/`.m4a`/`.webm` voice notes flow cleanly into Groq Whisper |
| **LangGraph Checkpoints** | Install **`langgraph-checkpoint-postgres`** + **`psycopg[binary]`** and swap `MemorySaver` → **`AsyncPostgresSaver`** against Supabase Postgres (keeping `MemorySaver` fallback for SQLite unit tests) |
| **Observability** | Wire **`Langfuse`** tracing (`trace_callback` in `GeminiNoteDrafter` using existing `LANGFUSE_*` keys in `backend/.env`) to record latency, model, tokens, and quote-check outcomes |
| **Legal / Content Ethics** | Short exact verbatim quotes (1–2 sentences) + brief factual context + explicit speaker/role/publication credit + link back. Never expose `raw_transcript` on public endpoints; never republish whole articles |

---

## Part A — Stitch Design Pass (Do First in New Chat)

Use the existing Stitch project (`projects/1704441758393691311`) or create a fresh canvas branch, and pass this exact brief:

```text
Redesign Cinerata's key desktop & mobile screens following our strict rules:

MANDATORY RULES:
- Plain, direct filmmaking language ONLY: Film, Scene, Note, Problem, Fix, Submit, Search, Guide.
- NO AI jargon or hype: never write "AI-powered", "autonomous", "unlock", "seamless", "elevate", "redefining", or poetic subtitles.
- NO decorative `[01]`/`[02]` prefixes, NO `01 / Problem` numbers, NO raw route eyebrows (`/LOGIN`, `/SUBMIT`).
- Preserve our approved design tokens:
  - Light ("Archival Print"): #F7F5F0 warm paper, #EFECE6 gallery mats, #141413 ink, #6B6861 muted, 1px hairline rgba(20,20,19,0.12), #C83E2B vermilion accent (sparingly).
  - Dark ("Screening Room"): #0D0D0E obsidian, #161618 elevated rail, #F2EFE9 ivory ink, #8E8B84 muted, 1px hairline rgba(242,239,233,0.12), #E5A93C projection amber accent.
  - Fonts: Newsreader (headings/quotes), Inter (UI/body), JetBrains Mono with tabular-nums (timestamps/metadata).
  - Sharp 0px–2px corners, zero drop shadows, zero rounded pill bloat.
- Reserve a clean empty slot beside the "Cinerata" wordmark for a future logo mark.
- Keep top header quiet: Cinerata | Browse, Submit, Guide | Search icon (⌘K), Theme toggle, Sign in / Account menu (mobile drawer under md).
- Footer includes official TMDB badge + exact notice: "This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB."

SCREENS TO DESIGN:
1. Homepage (`/`, Light + Dark):
   - Full-width MANUAL Featured Spotlight Carousel (3–4 curated slides; Prev/Next arrows, dot indicators, no auto-advance): native 16:9 TMDB film backdrop (unaltered, crisp) paired with oversized Newsreader pull-quote, filmmaker/role/publication attribution, headline, department + budget meta, and "Read note →".
   - Slim Search bar right below carousel (single search icon + input + Search button).
   - Distinct editorial shelves separated by 1px full-width hairlines:
     a) Latest Notes (asymmetric horizontal/grid layout using native 16:9 backdrops)
     b) Explore by Craft (clean borderless/hairline tiles linking to /guide/[topic] and filtered notes)
     c) Low Budget Notes (highlights genuine indie/open-movie interview notes like Cosmos Laundromat)
     d) Archive section with Dept/Budget filters, Sort (Newest/Oldest/A–Z), Editorial / List / Contact Sheet toggle, Load more.
2. Scene Note Breakdown (`/notes/[slug]`):
   - Clean Article Source Card (replaces "cannot be embedded" box) when source is a written article: unaltered 16:9 TMDB backdrop or 2:3 poster, film title, publication name, reading time, updated date, and "Read original interview ↗".
   - Quote-first sections (Problem, optional What Failed, How We Fixed It, optional Lesson) with a quiet "Copy quote" action beside each verified quote.
   - NO hardcoded per-article SVG diagrams (only real contributor-uploaded stills/sketches or official embeds).
   - Previous / Next Scene Note hairline footer navigation.
3. Global Search Dialog (`⌘K`):
   - Sharp 0px–2px modal palette grouping matches under Notes, Films, and Crew, plus an honest "No matching scene notes yet." empty state with a "Submit this question" CTA.
4. Film & Crew Directories (`/films`, `/people`) and Film Detail (`/films/[id]`):
   - `/films`: clean 2:3 uncropped TMDB poster grid with title, year, budget tier, and note count.
   - `/people`: quiet index showing TMDB headshot (or Newsreader initials monogram tile), name, primary role, and film count.
   - `/films/[id]`: clean 16:9 backdrop header + uncropped 2:3 poster, credits, and matching Scene Notes.
```

---

## Part B — Backend Pipeline Fixes & API Additions

### 1. Dependencies
#### [MODIFY] [pyproject.toml](../../../backend/pyproject.toml)
Add:
- `youtube-transcript-api`
- `langgraph-checkpoint-postgres`
- `psycopg[binary]`
- `langfuse` (or thin REST sender if keeping deps minimal)

### 2. Native TMDB `backdrop_url` Support
#### [NEW] `backend/alembic/versions/0006_film_backdrop_url.py`
- Add nullable `backdrop_url TEXT` on `films`.
- Optionally deprecate/leave `diagram_key` nullable on `scene_notes` (stop populating hardcoded SVG keys; clear values from the 3 seeded notes so no unverified SVG diagrams display).

#### [MODIFY] [film.py](../../../backend/app/db/models/film.py), [film.py schema](../../../backend/app/domain/schemas/film.py), [repositories.py](../../../backend/app/db/repositories.py)
- Add `backdrop_url: Mapped[str | None]` and persist it in `upsert_canonical_film()`.

#### [MODIFY] [tmdb.py](../../../backend/app/services/tmdb.py)
- Include `backdrop_url: _image_url(item.get("backdrop_path"), "w1280")` in `search_films()` results.

#### [MODIFY] [storage.py](../../../backend/app/services/storage.py)
- Update `resolve_note_cover(...)` priority:
  1. Uploaded scene still (`after` → `bts` → `before`) → `is_poster=False`
  2. Official YouTube interview thumbnail → `is_poster=False`
  3. Native `16:9` TMDB `backdrop_url` → `is_poster=False`
  4. Uncropped `2:3` TMDB `poster_url` → `is_poster=True`
- Add `download_object(key: str) -> tuple[bytes, str]` to `SupabaseStorageService` (enforcing `_validate_object_key`, max 50 MB read cap, `sb_secret_` vs legacy `Bearer` auth, bounded retry via `http_retry.py`).

#### [MODIFY] [publish_mainstream_notes.py](../../../backend/scripts/publish_mainstream_notes.py)
- Backfill `backdrop_url` for all 8 films from TMDB.
- Set `diagram_key = None` on *Dune*, *Sound of Metal*, and *Hail, Caesar!* so unverified hardcoded SVGs stop rendering.

### 3. Live `CloudTranscriber` Wiring (Voice Notes + YouTube Captions)
#### [NEW] `backend/app/services/youtube_captions.py`
- `fetch_youtube_captions(url: str) -> str` using `youtube-transcript-api` to fetch public English captions formatted with `[MM:SS]` markers (so Gemini drafts cite real clickable timestamps!).
- Raises `UnreadableSourceError` cleanly for non-YouTube URLs, private videos, or disabled captions. Never scrapes copyrighted HTML articles.

#### [MODIFY] [deps.py](../../../backend/app/api/deps.py)
- Wire `audio_fetcher=storage.download_object` and `caption_fetcher=fetch_youtube_captions` into `CloudTranscriber.from_settings(...)`.
- Wire `trace_callback=make_langfuse_trace_callback(settings)` into `GeminiNoteDrafter.from_settings(...)`.
- Swap `MemorySaver()` → `AsyncPostgresSaver` when `DATABASE_URL` points to Postgres (with clean startup setup inside `_lifespan`, and `MemorySaver()` fallback for SQLite unit tests).

### 4. Langfuse Observability & `Retry Draft`
#### [NEW] `backend/app/services/observability.py`
- Decoupled `make_langfuse_trace_callback(settings)` returning `None` when keys are unset. Records draft latency, model name, token usage, and quote-verification pass/fail counts using existing `LANGFUSE_*` keys in `backend/.env`.

#### [MODIFY] [notes.py](../../../backend/app/api/routes/notes.py)
- Ensure `note.source_name` copies `draft.source_name` when `body.source_name` is empty on `POST /api/submissions`.
- Add `POST /api/notes/id/{note_id}/retry-draft` (owner or curator): re-runs `draft_note` → `verify_quotes` from saved `note.raw_transcript`.
- Add public cached listing routes for `/films` and `/people` directory pages:
  - `GET /api/films` (`Cache-Control: public, max-age=120, stale-while-revalidate=600`) returning films with `poster_url`, `backdrop_url`, `year`, `budget_tier`, and published `note_count`.
  - `GET /api/people` (`Cache-Control: public, max-age=120, stale-while-revalidate=600`) returning credited people with `profile_url`, primary role, `film_count`, and `note_count`.
- Return `backdrop_url`, `updated_at`, and `prev_note` / `next_note` summary slugs on `GET /api/notes/{slug}` (and `backdrop_url` on `GET /api/notes` and `GET /api/films/{film_id}`).

---

## Part C — Frontend Redesign & Cleanup (After Stitch Approval)

- #### [DELETE] `frontend/src/components/note-diagrams.tsx`
  Remove hardcoded unverified per-article SVGs; keep universal diagrams strictly on `/guide`.
- #### [NEW] `frontend/src/components/spotlight-carousel.tsx`
  Manual carousel (Prev/Next, dots, `ArrowLeft`/`ArrowRight`, touch swipe, zero auto-advance, smooth `motion` transition respecting `prefers-reduced-motion`).
- #### [NEW] `frontend/src/components/global-search-dialog.tsx`
  `⌘K` / header `Search` trigger using already-installed `cmdk` + Radix `Dialog`, searching Notes, Films, and Crew with *"No matching scene notes yet."* + *"Submit this question"* link.
- #### [NEW] `frontend/src/app/films/page.tsx` & `frontend/src/app/people/page.tsx`
  Lightweight directory pages linked from footer & homepage (keeping top header quiet).
- #### [MODIFY] `frontend/src/components/browse-client.tsx`
  Implement approved Stitch magazine layout: Spotlight Carousel → slim Search bar → Latest Notes, Explore by Craft, Low Budget Notes → full filterable Archive.
- #### [MODIFY] `frontend/src/components/video-embed.tsx`
  Replace *"This source cannot be embedded directly inside the page"* with a clean editorial **Article Source Card** (unaltered backdrop/poster + publication name + `Read original interview ↗`).
- #### [MODIFY] `frontend/src/components/note-breakdown-client.tsx` & `sticky-tech-rail.tsx`
  Remove `NoteDiagram`, add **Copy quote** button, reading time estimate + updated date, and **Previous / Next Scene Note** links.
- #### [MODIFY] `frontend/src/components/draft-detail-client.tsx`
  Add **Retry draft** button when a submission is stuck in `draft` status.
- #### [MODIFY] `frontend/src/components/site-header.tsx` & `site-footer.tsx`
  Add quiet `Search` (`⌘K`) icon in header; add `Films` / `Crew` links in footer; optionally drop official downloaded TMDB SVG into `frontend/public/tmdb-logo.svg`.

---

## Part D — Live Evals, README & Architecture Vault

1. Run live evaluation script against Supabase Postgres (`pgvector` + Gemini embeddings + Jina reranker) and update `README.md` with real `Recall@3`, `MRR`, `Refusal Accuracy`, and `Quote Verification Rate` numbers.
2. Update local gitignored Obsidian vault (`docs/architecture/00 - Start Here.md`, `01 - System Architecture (C4).md`, `04 - Intake Workflow & Search (Preview).md`, `05 - Glossary & Design Decisions.md`, `Cinerata System Map.canvas`).
3. Keep ESLint setup (`eslint` + `eslint-config-next`) as an optional small hygiene task.

---

## Verification Plan

### Automated Tests
```powershell
# Backend
Set-Location backend
.venv\Scripts\alembic.exe upgrade head
.venv\Scripts\ruff.exe check .
.venv\Scripts\mypy.exe
.venv\Scripts\pytest.exe -v

# Frontend
Set-Location frontend
npm run typecheck
$env:NEXT_DIST_DIR=".next-verify"; npm run build
$env:PLAYWRIGHT_PORT="3001"; $env:NEXT_DIST_DIR=".next-verify"; npx playwright test --workers=1
```
*(Add unit tests for `storage.download_object`, `youtube_captions.py`, `observability.py`, `POST /api/notes/id/{id}/retry-draft`, `GET /api/films`, `GET /api/people`, and `prev_note`/`next_note`; update E2E for Spotlight carousel, `⌘K` search dialog, Article Source Card, Copy quote, `/films`, and `/people`.)*

### Live End-to-End Smoke Tests (Real Keys, No Fakes)
1. **Paste Transcript** on `/submit` → draft created, trace visible in Langfuse Cloud.
2. **Official YouTube URL** (e.g. *NYT Anatomy of a Scene*) on `/submit` → timestamped captions fetched automatically via `youtube-transcript-api`, draft generated.
3. **Short Voice Note (`.mp3`/`.wav`)** on `/submit` → Supabase Storage upload → `download_object` → Groq Whisper → Gemini draft → `/drafts/[id]`.
4. **Restart Backend** with a paused draft → verify `AsyncPostgresSaver` keeps the checkpoint intact.
5. **Visual Check (Light + Dark + 390px mobile):** Spotlight carousel renders crisp `16:9` TMDB backdrops, no empty side margins, no *"cannot be embedded"* box on article notes, no hardcoded SVGs on notes, `⌘K` dialog works on every route, `/films` and `/people` render cleanly.

---

## Copy-Paste Prompt for Your Next Chat

```text
Follow docs/superpowers/plans/2026-12-25-cinerata-next-session-plan.md.
Start with Part A (Stitch design pass first using the exact brief and AGENTS.md rules),
show me the Stitch preview for approval, then execute Parts B, C, and D step by step.
```
