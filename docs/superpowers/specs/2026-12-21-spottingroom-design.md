# SpottingRoom — Design Specification

**Date:** 2026-12-21
**Status:** Draft for User Review
**Repository Name:** `SpottingRoom` *(local folder currently awaiting manual rename once IDE handle closes)*
**Primary Domain:** Film Post-Production — Sound Spotting, Real Audio Matching, Re-conform & Post-Budgeting

---

## 1. Purpose & Success Criteria

SpottingRoom is a human-first web app for indie directors, editors, sound designers, and film students. Given a short rough cut (1–10 minutes), it inspects dialogue timing, shot cuts, and audio quality, proposes timecoded sound cues across six tracks, matches real human-recorded Creative Commons audio references, estimates post-sound costs, handles edit revisions (`v1 → v2` re-conform), and exports standard files used in DaVinci Resolve, Premiere Pro, and Pro Tools.

### Goals
- **Real industry utility:** Eliminate days of manual spotting sheets, temp-SFX hunting, license checks, and edit-revision re-conform work using open interchange formats (`.otio`, `.edl`, `.csv`, `.pdf`).
- **Strictly supportive (non-generative):** Never synthesizes audio, video, or scripts. Human taste, emotion, and final creative decisions stay completely with the filmmaker.
- **AI Engineering depth (Python-first):** Stateful `LangGraph` workflow with Postgres checkpointing and a human review pause (`interrupt()`), multimodal video/audio + acoustic DSP signal fusion, hybrid CC audio retrieval, a least-privilege `FastMCP` server, and a quantitative evaluation harness with cost/latency telemetry.
- **Approachable to newcomers:** Plain, direct UI copy with zero AI jargon, full Light/Dark mode, and a researched **`Guide`** page teaching core sound post-production concepts.
- **Feasible solo build:** 6-week MVP, $0–$20/mo running cost, zero heavy local GPU/CPU load (laptop-safe).

### Explicit Non-Goals (v1)
- No generative audio, video, music, or scriptwriting.
- No browser multitrack DAW, audio mixing, or video rendering.
- No full feature-length uploads (hard cap: 10 minutes / 150 MB proxy per cut in v1).
- No multi-tenant team billing or complex org RBAC in v1 (ships demo-first with preloaded Blender Open Movie scenes; auth/saved user workspaces can follow post-v1).
- No proprietary SaaS lock-in: every project exports clean `.otio`, `.edl`, `.csv`, and `.pdf` deliverables.

---

## 2. Hard Rules & Engineering Principles

### Copy & UI Rules
1. **Plain filmmaking language only.** No AI buzzwords, hype, or poetic subtitles. Use plain labels: *Film*, *Cut*, *Scene*, *Sound Cues*, *Budget*, *Re-conform*, *Export*, *Guide*.
2. **Light and Dark mode.** Respect `prefers-color-scheme` with a smooth manual toggle. Keep the video surface accurately framed via `color-scheme`.
3. **Typography:** `Newsreader` (understated headings), `Inter` (UI & readable prose), `JetBrains Mono` with `tabular-nums` (`HH:MM:SS:FF` timecodes).
4. **Motion & polish:** Purposeful transitions, loading skeletons, hover states, and smooth scroll choreography via `motion` and CSS View Transitions, respecting `prefers-reduced-motion`.
5. **Leverage proven libraries:** `shadcn/ui` / Radix primitives, `TanStack Table`, `wavesurfer.js`, `lucide-react`, `motion`. Check **Modern Web Guidance** before implementing dialogs, popovers, tables, dark mode, forms, and accessibility.

### Architecture Principles
- **SOLID:** Single-responsibility Python services (`ingest`, `signals`, `spotter`, `audio_match`, `reconform`, `budget`, `export`); strict interface protocols for external providers so swapping Gemini/Deepgram/Freesound requires zero graph edits.
- **KISS & YAGNI:** One Postgres database (`Supabase`), one object store (`Cloudflare R2`), one Python API (`FastAPI`), one serverless media worker (`Modal`), one lean frontend (`Next.js`). No premature microservices or message brokers.
- **CAP Trade-offs:**
  - **CP (Strong Consistency) in Postgres:** Spotting cues, human review statuses, `locked_by_human` flags, `reconform_diffs`, and LangGraph checkpoints use ACID transactions so approvals and edit-revision shifts never silently diverge.
  - **AP (High Availability / Graceful Degradation) for External APIs:** Rate limits or outages from Freesound, Jamendo, Deepgram, or Gemini trigger bounded retries with exponential backoff and persist partial completed stages; users can always review, edit, budget, and export existing cues even when a third-party search API is temporarily down.
  - **Durable Blob Storage (R2):** Media uploads go straight from browser to R2 via presigned URLs (never buffered in FastAPI RAM) with checksum verification.

---

## 3. Core User Flow

1. **Try or Upload:** Open a preloaded open-licensed demo scene (e.g., *Blender Open Movies: Charge* or *Spring*) or upload a 1–10 min `.mp4`/`.mov` proxy (≤ 150 MB), optional script (`.fountain`/`.pdf`/`.txt`), optional timeline (`.otio`/`.edl`/`.xml`), and optional plain-text director notes (e.g., *"keep music out until the door opens; corridor should feel quiet and tight"*).
2. **Process & Spot:** Cloud worker extracts audio, detects shot cuts, measures acoustic metrics, transcribes dialogue with speaker labels, and runs the `LangGraph` spotting workflow. Progress streams cleanly with human-readable stages (*Reading audio*, *Checking scenes*, *Drafting cues*, *Matching sound references*).
3. **Review (Human Pause):** Workflow pauses at `human_review_gate`. In the 3-pane workspace, the user plays the film synced to a waveform and cue lanes, inspects the exact evidence behind every cue, listens to real Freesound/Jamendo reference previews with **License Risk Badges**, and clicks **Accept**, **Edit**, **Lock**, or **Reject**.
4. **Budget & Clearance Check:** Deterministic calculator updates ADR hours, Foley days, sound-edit hours, low/mid/high indie cost bands, and flags non-commercial (`CC-BY-NC`) or unknown-license risks.
5. **Export or Re-conform:**
   - Download **`.otio`**, **`.edl`**, **CSV marker list** (DaVinci Resolve / Premiere / Pro Tools ready), and **PDF Spotting & Attribution Sheet**.
   - Upload **Cut v2** (new video proxy and/or updated `.otio`/`.edl`) to run deterministic re-conform and inspect `UNCHANGED`, `SHIFTED`, `TRIMMED`, and `ORPHANED` cues before exporting the updated sheet.

---

## 4. System Architecture

```text
Browser (Next.js / TypeScript)
  │  1. Presigned PUT upload (≤ 150 MB proxy)
  ▼
Cloudflare R2 (video proxies, 16 kHz .wav stems, .otio/.edl/.pdf exports)
  │
  ▼
FastAPI Backend (Python 3.12)
  ├── Postgres + pgvector (Supabase free tier)
  │     • relational domain data + 768-dim scene search embeddings
  │     • LangGraph AsyncPostgresSaver checkpoints
  ├── Modal Serverless Worker (cloud CPU — zero local laptop load)
  │     • ffmpeg audio extraction + loudness/peak/silence metrics (librosa)
  │     • PySceneDetect shot boundary detection
  ├── Cloud AI & Media Providers (behind abstract interfaces)
  │     • Deepgram / Groq Whisper (word-level diarized timestamps)
  │     • Gemini Multimodal API (video + audio + script scene analysis)
  │     • Freesound APIv2 (text + acoustic descriptor SFX/foley search)
  │     • MTG-Jamendo API v3.0 (CC music tracks & mood/instrument tags)
  ├── FastMCP Server (`spottingroom-mcp`)
  │     • Least-privilege tools over session read, CC search, re-conform, export
  └── Langfuse Cloud (trace spans, token/API cost per minute, p50/p95 latency)
```

### Cost & Thermal Profile (v1 Target: $0–$20/mo)
| Layer | Provider | Expected v1 Tier |
| :--- | :--- | :--- |
| Frontend hosting | Vercel | Free tier |
| API hosting | Railway / Render / Student Pack | Free–$5/mo |
| Database + `pgvector` | Supabase Postgres | Free tier |
| Media & export storage | Cloudflare R2 | Free tier (10 GB) |
| Audio/shot worker | Modal | Free monthly starter credits |
| Speech transcription | Deepgram / Groq Whisper | Free credits / tier |
| Video/audio reasoning | Gemini API | Free / low-cost tier (short clips) |
| SFX & music lookup | Freesound APIv2 + Jamendo API | Free (with CC attribution) |
| Tracing & eval telemetry | Langfuse Cloud | Free tier |

---

## 5. Six-Node LangGraph Pipeline

Every node reads and updates a typed Pydantic v2 `SpottingState` persisted in Postgres:

1. **`ingest_signals` (Deterministic):** Invokes Modal worker to extract 16 kHz mono WAV, detect shot boundaries (`PySceneDetect`), compute acoustic telemetry (LUFS/dBFS curve, digital clipping spikes, abrupt room-tone drops, silence spans), and run cloud transcription with word-level timestamps and speaker labels.
2. **`multimodal_scene_analyst` (Cloud VLM/Audio):** Processes scene chunks (proxy clip + telemetry summary + optional script excerpt + director notes) via Gemini Multimodal API. Produces structured visual, action, and acoustic observations tied to valid millisecond bounds.
3. **`cue_spotter_and_diagnostician` (Structured Output + Repair Loop):** Drafts cues across six tracks:
   - `ADR` (clipped/noisy/overlapping dialogue replacements or missing lines)
   - `FOLEY` (footsteps, cloth, object interactions needing tactile recording)
   - `SFX` (doors, impacts, vehicles, spot effects)
   - `AMBIENCE` (room tone, exterior beds, spatial continuity transitions)
   - `MUSIC` (placement/drop-out suggestions aligned with director notes and cut energy)
   - `DIAGNOSTIC` (technical flaws: clipping, abrupt room-tone cuts, dialogue-noise collision, J-cut/L-cut opportunities)
   - Runs a strict Pydantic validator (`0 <= start_ms < end_ms <= duration_ms`, non-empty `evidence_ref`). Invalid outputs trigger at most **one** repair retry before logging a flagged warning.
4. **`cc_audio_retriever` (Hybrid Retrieval + License Classifier):** For `FOLEY`, `SFX`, `AMBIENCE`, and `MUSIC` cues, queries Freesound APIv2 (keywords + acoustic descriptors: duration, loudness, pitch, roughness) and MTG-Jamendo (mood/instrument tags). Ranks top 5 real recordings and assigns a deterministic license risk tier:
   - `safe` (`CC0` / Public Domain)
   - `attribution` (`CC-BY` — credit required on cue sheet)
   - `nc_warning` (`CC-BY-NC` — festival-only / non-commercial risk)
   - `clearance_required` (unknown, ND, or conflicting terms)
5. **`human_review_gate` (`interrupt()`):** Suspends execution in Postgres until the user reviews cues and resumes. Edits/approvals never re-run expensive upstream video analysis.
6. **`budget_and_export_node` (Deterministic):** Computes estimated post-sound effort (ADR hours, Foley days, sound-edit hours) and low/mid/high cost bands from the active `budget_profiles` row, then generates downloadable `.otio`, `.edl`, `.csv`, and `.pdf` deliverables (including attribution ledger).

---

## 6. Data Model (Postgres + `pgvector`)

- **`projects`**: `id (uuid)`, `title`, `fps (numeric)`, `director_intent (text)`, `is_demo (bool)`, `created_at`, `updated_at`
- **`cut_versions`**: `id (uuid)`, `project_id (fk)`, `version_num (int)`, `label (text)`, `video_r2_key`, `audio_r2_key`, `otio_r2_key (nullable)`, `script_text (nullable)`, `duration_ms (int)`, `transcript_json (jsonb)`, `telemetry_json (jsonb)`, `processing_status`, `error_detail (nullable)`, `created_at`
- **`scenes`**: `id (uuid)`, `cut_version_id (fk)`, `scene_index (int)`, `start_ms (int)`, `end_ms (int)`, `script_excerpt (text)`, `visual_summary (text)`, `embedding (vector(768))`
- **`spotting_cues`**: `id (uuid)`, `cut_version_id (fk)`, `scene_id (fk nullable)`, `track (enum)`, `start_ms (int)`, `end_ms (int)`, `title (text)`, `description (text)`, `evidence_ref (jsonb)`, `severity (low|med|high)`, `review_status (pending|accepted|edited|rejected)`, `locked_by_human (bool)`, `human_note (text nullable)`, `parent_cue_id (uuid nullable)`
- **`audio_candidates`**: `id (uuid)`, `cue_id (fk)`, `source (freesound|jamendo)`, `external_id (text)`, `title (text)`, `creator (text)`, `source_url (text)`, `preview_url (text)`, `duration_ms (int)`, `license_code (text)`, `risk_tier (enum)`, `descriptors_json (jsonb)`, `rank_score (float)`, `selected (bool)`
- **`reconform_diffs`**: `id (uuid)`, `project_id (fk)`, `from_cut_id (fk)`, `to_cut_id (fk)`, `method (otio|transcript)`, `summary_json (jsonb)`, `created_at`
- **`budget_profiles`**: `id (uuid)`, `project_id (fk)`, `currency (text)`, `adr_hourly_rate (numeric)`, `foley_day_rate (numeric)`, `sound_edit_hourly_rate (numeric)`, `contingency_pct (numeric)`
- **LangGraph checkpoints**: Managed via `AsyncPostgresSaver` tables in Postgres.

All timestamps inside the DB are canonical integer milliseconds (`start_ms`, `end_ms`). Conversion to SMPTE timecode (`HH:MM:SS:FF`) happens deterministically at the API/export boundary using `project.fps` (supporting `23.976`, `24`, `25`, `29.97`, `30`).

---

## 7. Deterministic Cut v1 → v2 Re-conform Algorithm

Runs without LLM guesswork:
1. **Tier 1 (`otio` / `.edl` exact):** Parses both timelines with `OpenTimelineIO`, matches surviving source clip spans by `(media_ref, source_range)`, and computes exact millisecond offsets per edit segment.
2. **Tier 2 (`transcript` anchor fallback):** When no `.otio`/`.edl` is provided, aligns word-level transcripts (`v1` vs `v2`) via sequence matching to identify contiguous anchored blocks and linearly maps timestamps inside each block.
3. **Cue Mapping:** Every `v1` cue produces one deterministic outcome on `v2`:
   - `UNCHANGED` (`|Δ| == 0` ms)
   - `SHIFTED` (`Δ != 0` ms, duration preserved)
   - `TRIMMED` (overlaps an edit boundary; new bounds flagged for review)
   - `ORPHANED` (underlying span removed; kept in diff report so human notes are never lost)
   All `locked_by_human` notes and selected audio references carry over via `parent_cue_id`.

---

## 8. `spottingroom-mcp` Server (FastMCP)

Expose a clean Python `FastMCP` server decoupled from the web UI so external tools or editor workflows can inspect projects safely:
- **Read tools (read-only scope):** `list_projects`, `get_cut_summary`, `list_cues`, `search_cc_audio`, `estimate_post_budget`
- **Action tools (validated inputs, no destructive deletes):** `reconform_diff`, `export_markers` (returns signed download URL or structured text for `.otio`/`.edl`/`.csv`)
- **Trust boundaries:** Strict Pydantic input validation, project ID scoping, rate limits, and explicit rejection of arbitrary URLs or shell/file paths.

---

## 9. Frontend Routes & Experience

1. **`/` (Home — Film & Workspace Hub):** Clean, calm landing page explaining what SpottingRoom does in plain English, a one-click **Open Demo Film** entry, **Upload a Cut** flow, and concise cards for recent projects.
2. **`/projects/[id]` (Spotting Workspace — 3-Pane Studio):**
   - *Top bar:* Project title, cut version switcher (`v1` / `v2` diff badge), live **Budget** summary (`$X,XXX – $Y,YYY` + license warning count), **Save / Resume Review**, **Export** menu, Light/Dark toggle, link to **Guide**.
   - *Center pane:* HTML5 video player synced to `wavesurfer.js` waveform + color-coded horizontal cue lanes (`ADR`, `FOLEY`, `SFX`, `AMBIENCE`, `MUSIC`, `DIAGNOSTIC`), click-to-seek, keyboard controls (`Space` play/pause, `J`/`K`/`L` shuttle, `A` accept, `R` reject, `N` next cue).
   - *Right pane:* Sortable cue table (`TanStack Table`) + slide-in cue inspector showing plain-English rationale, evidence link (timestamp/metric/transcript quote), real Freesound/Jamendo audio preview cards with license risk badges, and manual edit/lock controls.
   - *Native dialogs/popovers:* Re-conform upload + diff viewer, Budget rate editor, Export format selector.
3. **`/guide` (Plain-English Film Sound & Post Guide):**
   - Well-researched beginner reference with visual mini-diagrams and clear examples covering: *What happens after picture lock*, *The 6 sound tracks (Dialogue/ADR, Foley, SFX, Ambience, Room Tone, Music)*, *Spotting sessions*, *J-cuts & L-cuts*, *Why edit revisions break sound (Re-conform)*, *How `.otio`, `.edl`, and cue sheets work*, and *Creative Commons vs. festival vs. streaming music rights*.

---

## 10. Evaluation Harness, Telemetry & Testing

### Golden Benchmark (`evals/`)
10–12 legally open scenes from **Blender Open Movies** (*Charge*, *Spring*, *Tears of Steel*, *Sintel*) plus 3 synthetic `v1 → v2` cut revisions and 3 injected acoustic-flaw clips (hard clipping, dropped room tone, loud background burst under speech).
- **Cue Detection:** Precision, Recall, and F1 within ±1.5 s tolerance.
- **Diagnostic Recall:** % of injected acoustic flaws flagged accurately.
- **Re-conform Error:** Median absolute ms delta on shifted cues (targets: `0 ms` for OTIO, `< 250 ms` for transcript fallback) + orphan recall.
- **Evidence Grounding:** % of cues citing valid in-range transcript/telemetry/frame evidence; post-retry Pydantic schema failure rate (target `< 2%`).
- **Efficiency:** Cost per minute of footage (`$/min`) and `p50`/`p95` stage latency captured via **Langfuse Cloud**.

### Test Layers
- **Unit (`pytest`):** Frame/ms timecode math (`23.976/24/25/29.97/30 fps`), OTIO & EDL serialization, re-conform mapping, license-risk classifier, budget calculator.
- **Integration / Contract:** Recorded fixtures for Gemini, Deepgram/Groq, Freesound, and Jamendo; FastMCP input validation and scope boundary tests.
- **CI (GitHub Actions):** Runs deterministic unit + contract tests and schema checks on every PR. Live LLM/video evals run manually or on release tags to protect API budget.
- **UI Smoke (`Playwright`):** Theme toggle (light/dark), cue selection syncing video seek, accept/edit/reject flow, Guide page render, export download trigger.

---

## 11. Error Handling & Edge Cases

- **Upload validation:** Reject unsupported containers, clips > 10 min or > 150 MB before queuing Modal work.
- **Missing optional inputs:** Works with video only; script and `.otio`/`.edl` enrich results but are never required.
- **External API outages / rate limits:** Bounded retries with jitter; if Freesound/Jamendo fails, mark candidate list as `retry_available` while keeping cues, budget, and exports usable.
- **No-dialogue films / silent scenes:** Skip empty ADR assumptions; focus on Foley, Ambience, SFX, Music, and visual cues.
- **Export safety:** Never export rejected cues by default; include an explicit attribution appendix listing every selected `CC-BY` / `CC-BY-NC` item with creator name and source URL.

---

## 12. Six-Week Build Roadmap

- **Week 1 — Foundation:** Clean git repo, `AGENTS.md`, Supabase schema + migrations, FastAPI skeleton, R2 presigned uploads, Modal worker (`ffmpeg` + `PySceneDetect` + `librosa`).
- **Week 2 — Pipeline:** `LangGraph` 6-node graph, `AsyncPostgresSaver` checkpointing, Pydantic repair loop, Deepgram/Groq + Gemini integration, Langfuse telemetry.
- **Week 3 — Audio, Budget & Exports:** Freesound APIv2 + MTG-Jamendo hybrid matcher, license-risk classifier, budget calculator, `.otio`/`.edl`/`.csv`/`.pdf` exporters.
- **Week 4 — Re-conform & MCP:** Deterministic `v1 → v2` OTIO + transcript-anchor re-conform engine and `spottingroom-mcp` FastMCP server.
- **Week 5 — Studio UI & Guide:** Next.js app (Light/Dark, typography, motion, `wavesurfer.js`, `TanStack Table`, keyboard shortcuts, Modern Web Guidance patterns) + **`/guide`** page.
- **Week 6 — Evals, Demo & Outreach:** Golden Blender benchmark + metrics table in README, Playwright smoke tests, 90-second demo video, live deploy with preloaded demo film, cold-DM outreach to indie editors/sound designers/short-film directors.

---

## 13. Security & Privacy Notes

- Keep all secrets in environment variables (never committed); provide `.env.example`.
- Enforce strict MIME/size/duration checks server-side and signed time-limited R2 URLs.
- Respect Freesound and Jamendo ToS: display creator attribution and source links, never redistribute lossless originals as a raw sound library clone.
- Respect Blender Open Movies license attribution on demo scenes.
