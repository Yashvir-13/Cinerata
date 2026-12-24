# Cinerata — Design Specification

**Date:** 2026-12-22
**Status:** Approved (Design + UI/UX Pass Locked)
**Project Name:** `Cinerata` (`d:\Projects\Cinerata`)
**One-Line Summary:** A searchable library of short, honest "How We Made This Scene" breakdowns from real filmmakers — structured as **Problem → What Failed → How We Fixed It → Lesson**, linked to exact timestamps in the original clip or interview.

---

## 1. Purpose & Success Criteria

Most real filmmaking wisdom is trapped inside 60–90 minute podcasts, scattered Reddit threads, or long articles. Visual reference libraries show the finished shot without explaining the struggle, budget, or decisions behind it.

**Cinerata** makes real filmmaking problem-solving easy to search, read, and learn from — and gives emerging filmmakers a clean page that credits their crew and links back to their film.

### Goals
- **Genuine real-world value:** Turn messy interviews and voice notes into short, searchable **Problem → Fix** breakdowns backed by real timestamps and quotes.
- **Human-first & grounded:** Never invent advice or write in a fake director voice. Every published note uses the filmmaker's real words, verified against the source, and approved by a human.
- **Modern AI engineering (Python-first):**
  1. Stateful 4-step **LangGraph** intake workflow (transcribe → draft → quote verification loop → human approval pause).
  2. **Hybrid Problem Search + Reranking** (Postgres full-text + `pgvector` meaning search + RRF blend + strict citation/timestamp return + honest *"No matching notes yet"* refusal).
  3. **Automated quality checks (`evals/`)** measuring search accuracy, quote verification, and cost per note, tracked with **Langfuse**.
- **Simple to understand & finish:** 4 main areas (plus dedicated `/guide/[topic]` sub-pages), zero bloated social features, easy to explain in 20 seconds.
- **Beginner-friendly & approachable:** Plain copy (zero AI jargon, zero inflated names), Light + Dark mode, and a built-in **`Guide`** page.
- **Laptop-safe & affordable:** 100% cloud APIs for heavy tasks, `$0–$20/mo` running cost target.

### Explicit Non-Goals (v1)
- No comments, likes, followers, DMs, or social-feed bloat.
- No hosting pirated full movies (embed official YouTube/Vimeo links with full credit).
- No AI generating scripts, scenes, video, audio, or fake filmmaker quotes.
- No heavy local GPU/ML models during dev or demo.

---

## 2. Hard Rules & Engineering Principles

- **Plain language only:** Never use AI hype, poetic subtitles, or pretentious titles. Call a film a **Film**, a scene a **Scene**, a breakdown a **Scene Note**, a search **Search**, a guide **Guide**.
- **SOLID, YAGNI, KISS:** Clean, small Python services with provider interfaces (easy to swap Gemini, Deepgram/Groq, etc.) and one database (`Supabase Postgres` + `pgvector`).
- **CAP trade-offs:**
  - **Strong consistency (Postgres / CP):** Published notes, human approvals, crew credits, quote verification records, and LangGraph checkpoints use ACID transactions.
  - **Graceful availability (External APIs / AP):** Transcription or drafting API rate limits/outages use bounded retries and keep saved raw sources/drafts intact so nothing is lost.
- **UI/UX & Visual Design (Approved):** Editorial film-magazine system designed in Stitch (`https://stitch.google.com/projects/1704441758393691311`):
  - **Light Mode ("Archival Print"):** `#F7F5F0` warm paper, `#EFECE6` mats, `#141413` ink, `#6B6861` muted ink, `1px` hairlines, `#C83E2B` vermilion accent (used sparingly).
  - **Dark Mode ("Screening Room"):** `#0D0D0E` matte obsidian, `#161618` elevated rail, `#F2EFE9` warm ivory ink, `#8E8B84` muted ink, `1px` hairlines, `#E5A93C` projection amber accent.
  - **Sharp gallery geometry:** `0px–2px` frame corners, zero drop shadows, zero rounded pill bloat; `Newsreader` headings, `Inter` body (`62–65ch`), `JetBrains Mono` (`tabular-nums`) for indices `[01]` and timestamps (`02:14`).
  - Uses proven libraries (`shadcn/ui` / Radix, `motion`, `lucide-react`) and **Modern Web Guidance** for dialogs, popovers, combobox/autocomplete, forms, color scheme, and accessibility.

---

## 3. Pages & Navigation (Functional Scope)

1. **`/` — Browse & Search**
   - Borderless uppercase taxonomy strip (`ALL`, `DIRECTING`, `EDITING`, `SOUND`, `LIGHTING`, `CAMERA`, `BUDGET`, plus problem tags like `ECHO`, `ONE LAMP`, `TWO-SHOT`), `EDITORIAL` / `LIST` / `CONTACT SHEET` view toggle, asymmetric **1-up featured lead** + **2-up hairline-divided entries**.
   - **Problem Search:** Ask plain questions (*"dialogue echoes in an empty room"*, *"night scene with one lamp"*, *"pacing feels flat in a two-shot"*). Returns matching real Scene Notes with the exact supporting quote and timestamp. If score falls below threshold, returns an honest *"No matching scene notes yet"* state with a link to submit one.
2. **`/notes/[slug]` — Breakdown Page**
   - Asymmetric 2-column magazine layout: left column (`~64%`, `65ch` prose) with embedded official source video/interview + clickable timestamp pills, numbered hairline sections (`01 / PROBLEM`, `02 / WHAT FAILED`, `03 / HOW WE FIXED IT`, `04 / LESSON`), and interactive **Before / After draggable split-frame scrubber** (when images are attached); right **sticky technical rail** (`~32%`) with film specs, active chapter timestamp index, **canonical crew/cast credits** (linking to all Scene Notes featuring that film or person), original source link, and related notes.
3. **`/submit` — Add a Scene Note (Call-Sheet Studio)**
   - **Canonical Film & People Autocomplete (Combobox):** Search films via **TMDB API** (+ existing local records) to pick the exact film (`tmdb_id`), auto-filling title, year, poster, and suggested crew/cast. Search crew & cast via **TMDB Person** autocomplete (`tmdb_person_id`) so duplicates/spelling drift never happen. Clean fallback (`Add unlisted film` / `Add unlisted person`) checks existing local records first so indie shorts not yet on TMDB still work cleanly.
   - **Input source tabs:** `YouTube / Interview Link`, `Voice Note Upload`, or `Paste Transcript`.
   - **Photos, Frames & Clips upload zone:** Drag-and-drop strip (direct presigned upload to **Supabase Storage**, behind a swappable `StorageProtocol`) for **Before/After stills**, **behind-the-scenes photos**, **lighting/blocking sketches**, and **short video clips (`.mp4`/`.mov`)** with role tags (`BEFORE`, `AFTER`, `BTS`, `CLIP`), timestamp inputs, and captions.
   - **Live Review Draft:** Editable 4-part draft (`Problem`, `What Failed`, `How We Fixed It`, `Lesson`), suggested tags, and speaker quotes with clear verification marks (`Verified in source` vs `Needs check`). Nothing publishes until a human clicks **Approve & Publish**.
4. **`/guide` — Filmmaking Basics (Hub)**
   - Clean editorial index linking to **6 dedicated topic pages** (no giant cramped single-page scroll), each showing a preview visual, brief plain-English summary, and direct navigation:
     - `/guide/directing` — blocking, staging, 180° axis diagram, eyelines
     - `/guide/camera` — shot sizes (`WIDE` / `MEDIUM` / `CLOSE-UP`), lens focal lengths (`24mm` / `50mm` / `85mm`)
     - `/guide/lighting` — interactive hard vs soft light split comparison, 3-point overhead diagram
     - `/guide/editing` — J-cut / L-cut timeline diagrams, match cut paired stills
     - `/guide/sound` — stacked 5-track mix diagram (clean vs cluttered) with waveform visuals
     - `/guide/budget` — visual allocation bars across No Budget, Low, and Indie shoots
   - Every topic page ends with curated links directly to matching Scene Notes.

---

## 4. Simple, Python-First Architecture

```text
Next.js Frontend (Light + Dark, UI/UX redesigned in dedicated pass)
        │
        ▼
FastAPI Backend (Python 3.12)
  ├── Supabase Postgres + pgvector (free tier)
  │     • films, scene_notes, crew_credits, tags, note_chunks (tsvector + vector)
  │     • LangGraph checkpoints (AsyncPostgresSaver)
  ├── 4-Step LangGraph Intake Workflow
  │     1. ingest_source (cloud Deepgram/Groq Whisper or transcript fetch)
  │     2. draft_note (Gemini API → strict Pydantic 4-part schema)
  │     3. verify_quotes (deterministic check against transcript; max 1 retry)
  │     4. human_review (interrupt() pause → human edits & approves)
  ├── Hybrid Search Engine
  │     • Postgres full-text (BM25/ts_rank) + pgvector cosine similarity
  │     • Reciprocal Rank Fusion (RRF) + threshold refusal + quote citations
  ├── TMDB Lookup Service (cached autocomplete + attribution)
  │     • /api/lookup/films & /api/lookup/people (merges local DB + TMDB)
  ├── Supabase Storage (free 1 GB, same project — R2 drop-in later)
  │     • presigned PUT uploads for voice notes, frames, BTS photos & short clips
  └── Langfuse Cloud (free tier)
        • traces, latency, cost per drafted note, search metrics
```

### Target Running Cost: $0–$20/mo
| Layer | Service | Tier |
| :--- | :--- | :--- |
| Frontend | Vercel | Free |
| Backend | Railway / Render / Student Pack | Free–$5/mo |
| Database + Search | Supabase Postgres + `pgvector` | Free |
| Media Uploads | Supabase Storage *(1 GB free; swap to R2 later if needed)* | Free |
| Search Reranker | Cohere / Jina Reranker *(optional; falls back to RRF)* | Free tier |
| Film & Crew Lookup | TMDB API *(free non-commercial w/ attribution)* | Free |
| Transcription | Deepgram / Groq Whisper | Free credits / tier |
| Structuring & Embeddings | Gemini API | Free / low-cost tier |
| Tracing | Langfuse Cloud | Free |

---

## 5. Core Data Model (Canonical Entities, Zero Duplicates)

- **`films`**: `id (uuid)`, `tmdb_id (int unique nullable)`, `title`, `year`, `poster_url (nullable)`, `film_url`, `source_embed_url`, `budget_tier (no_budget|low|indie|studio)`, `created_at`
- **`people`**: `id (uuid)`, `tmdb_person_id (int unique nullable)`, `name`, `profile_url (nullable)`, `created_at` *(prevents `"C. Nolan"` vs `"Christopher Nolan"` duplicates)*
- **`film_credits`**: `id (uuid)`, `film_id (fk)`, `person_id (fk)`, `role (director|editor|cinematographer|sound|cast|other)`, `character_name (nullable)`
- **`scene_notes`**: `id (uuid)`, `slug (unique)`, `film_id (fk)`, `title`, `department (directing|editing|sound|lighting|camera|budget)`, `problem (text)`, `failed_attempt (text)`, `fix (text)`, `lesson (text)`, `tags (text[])`, `quotes_json (jsonb: [{quote, start_ms, end_ms, verified}])`, `media_json (jsonb: [{storage_key, kind: before|after|bts|clip, caption, start_ms}])`, `raw_transcript (text)`, `source_type (url|audio|text)`, `source_url (text)`, `status (draft|in_review|published)`, `submitted_by_kind (filmmaker|community|editorial)`, `submitted_by_name (text nullable)`, `contributor_verified (bool default false)`, `published_at`, `created_at`
- **`note_search_index`**: `id (uuid)`, `scene_note_id (fk)`, `chunk_kind (problem|failed_attempt|fix|lesson|quote)`, `content (text)`, `start_ms (int nullable)`, `tsv (tsvector)`, `embedding (vector(768))`
- **LangGraph checkpoints**: Managed automatically via `AsyncPostgresSaver`.
- **Planned (Task 7b — Auth & Roles):** `profiles` table (`user_id`, `role: reader|curator|admin`, `verified_person_id nullable`) backed by **Supabase Auth** (never store roles in user-editable `user_metadata`).
- **Planned (v1.5 — Multi-film Essays):** separate `editorials` table linking to multiple `scene_notes`, keeping `scene_notes` clean for single-scene breakdowns.

*Unique constraints on `films.tmdb_id` and `people.tmdb_person_id` (plus case-insensitive normalized lookup for unlisted indie entries) guarantee one canonical row per film or person. Note: TMDB is free for non-commercial use with attribution; commercial scaling later requires a TMDB commercial license.*

---

## 6. Seed Content, Open Submissions & Filmmaker Verification

- Curate **15–20 real breakdowns** from public indie filmmaker interviews, director Q&As, open films (e.g., Blender Open Movies), and public craft talks — **always linking back to and crediting the original creator and video/interview**.
- **Anyone can submit** on `/submit` (after signing in via **Supabase Auth**): Browse, Search, and `/guide` stay 100% public with no login required.
- **3 plain provenance/verification tiers** (never pretend a filmmaker submitted a curated interview):
  - **`community`** (*"Added by community · Source verified"*): Anyone signed in referencing a real public interview or open film.
  - **`editorial`** (*"Curated by Cinerata · Source verified"*): Team-curated breakdowns from public sources.
  - **`filmmaker`**: Starts with `contributor_verified = false` until a human curator confirms real public proof (production-domain email, link-back/code from an official social/Vimeo/website, or direct DM confirmation).
- Simultaneously launch **`/submit`** so indie directors, editors, DPs, and sound designers reached via cold DM can drop a 5-minute voice note or clip link and get a finished Scene Note page crediting their entire crew.
- **Auth choice:** **Supabase Auth** (same project as Postgres & Storage, 50k MAU free, native RLS). Roles (`reader`, `curator`, `admin`) live in Postgres `profiles` or server-only `app_metadata` — never `user_metadata`.

---

## 7. Evaluation Harness (`evals/`) & Testing

### Quality Metrics (Real Numbers in README)
1. **Quote Verification Rate:** On 10 raw interview transcripts, % of extracted quotes that match the real transcript verbatim (or normalized match) with valid timestamps.
2. **Search Quality:** On 25 realistic filmmaking problem queries (including 5 unanswerable queries), measure **Recall@3**, **MRR**, and **Refusal Accuracy** (correctly saying *"No matching notes yet"* on unanswerable queries).
3. **Efficiency:** Cost per drafted Scene Note and `p50`/`p95` latency via **Langfuse Cloud**.

### Automated Tests
- **Unit (`pytest`):** Quote verifier (exact + normalized matching, catching hallucinated quotes), RRF hybrid ranking + refusal threshold, Pydantic schemas, timestamp formatting.
- **Integration:** Mocked Gemini/transcription responses through the 4-step `LangGraph` workflow (verifying `interrupt()` pause and human approval resume, plus graceful retry/partial state on API 429).
- **CI (GitHub Actions):** Runs unit/integration tests and frontend build/typecheck on every PR.

---

## 8. Error Handling & Edge Cases

- **Unsupported URL / missing captions / private video:** Fail clearly in plain English and invite the user to upload a short audio clip or paste text instead.
- **Quote mismatch during drafting:** Retry drafting **once** with the mismatched quote flagged; if still unmatched, mark it `verified: false` so the human reviewer sees and fixes or deletes it before publishing.
- **Unmatched search query:** Return `results: []` with a clear *"No matching scene notes yet"* message — never fabricate advice.
- **External API outage / rate limit (429):** Save raw transcript/submission safely as `draft` with a plain retry button.

---

## 9. Next Phases (Clean & Sequential)

1. **UI/UX Design Pass (Done):** Locked in Stitch (`https://stitch.google.com/projects/1704441758393691311`).
2. **Implementation Plans (Done):** Backend (`docs/superpowers/plans/2026-12-22-cinerata-backend.md`) and Frontend (`docs/superpowers/plans/2026-12-22-cinerata-frontend.md`).
3. **Build Order:**
   - Week 1: Backend scaffold, Postgres schema, 4-step `LangGraph` intake + quote verifier.
   - Week 2: Hybrid Problem Search + RRF + refusal threshold + seed 15–20 real Scene Notes.
   - Week 3: Next.js UI (based on approved design pass) + Light/Dark + animations + `/guide` page.
   - Week 4: `evals/` benchmark + README with real numbers + deploy live + start featuring indie filmmakers via DM.
