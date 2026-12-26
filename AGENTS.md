# Cinerata — Project Rules

## Voice & Copy (Non-Negotiable)
- Write in plain, direct, human filmmaking language on every page, button, tooltip, error, and doc.
- **No AI jargon, no hype, no poetic subtitles.** Never say "AI-powered", "autonomous orchestration", "unlock", "seamless", "elevate", or "redefining visual storytelling".
- Use plain names for plain things: **Film**, **Scene**, **Note**, **Problem**, **Fix**, **Submit**, **Search**, **Guide**.

## Product Ethics
- Strictly **supportive and grounded in real filmmakers' words**. Never invent filmmaker opinions or generate synthetic scenes/scripts.
- Every quote and timestamp in a Scene Note must be verified against the original source transcript or audio and approved by a human before publishing.
- When YouTube captions are unavailable, keep video-URL drafts **summary-only (`quotes: []`)** — never save auto-generated quotes or timestamps from Gemini `video_url` without a real transcript. Humans add verified quotes from the player before publishing.
- Credit every filmmaker, department head, and original source video/interview clearly with links back.
- Keep non-person studios/organizations (e.g., `Blender Foundation`) credited on film pages, not inside the individual `/people` Crew directory.
- Prefer clean, unwatermarked native `16:9` TMDB backdrops ahead of raw YouTube thumbnails on covers and hero frames. Never apply CSS filters to or pixel-scrape TMDB artwork.

## UI & Design Standards
- Support **both Light and Dark mode** with a smooth toggle respecting OS preference.
- Use refined, highly readable typography (`Newsreader` for headings, `Inter` for UI/body, `JetBrains Mono` with `tabular-nums` for timestamps).
- Load variable Google Fonts (`Newsreader`, `Inter`, `JetBrains_Mono`) **without** redundant `weight` arrays in `next/font/google` to avoid duplicate font URLs triggering Next.js `loader.js` build flakes.
- Include tasteful modern animations, transitions, loading states, hover effects, and smooth scrolling while respecting `prefers-reduced-motion`.
- **Do not hand-roll solved UI primitives.** Use proven libraries (`shadcn/ui` / Radix, `lucide-react`, `motion`, etc.) and follow **Modern Web Guidance** for dialogs, popovers, forms, color scheme, and accessibility.
- Maintain a built-in **`Guide`** page explaining filmmaking basics and crew roles in plain English for beginners.
- **Visual direction (borderless cinema-craft publication):**
  - `Cotton Print` Light (`#F8F6F2` paper, `#FFFFFF` surface, `#141311` ink, `#C83E2B` vermilion) and `Screening Room` Dark (`#0B0B0C` obsidian, `#111113` surface, `#F3EFE8` ivory ink, `#E5A93C` amber), toggled with the minimal Fresnel studio lamp (`Worklight` / `Screening`).
  - Brand mark is the **Splice-Notch "C"** (`brand-mark.tsx` + adaptive `frontend/src/app/icon.svg`).
  - Let stills breathe **edge-to-edge** with zero nested border/mat padding around images. Keep static grain strictly at **`z-index: 0`** behind content, never stamped over photography or text.
  - Full-bleed `/` hero uses a gentle concave bottom curve (`fill="var(--bg)"`), unified theme accent (`--hero-accent`), and a quiet `16:9` ↔ `2.39:1` film-gate toggle (top matte bar stays `#09090a` cinema black in both themes).
  - On `/notes/[slug]`, per-film LUT accents (`accent_light`/`accent_dark`) stay hand-curated, WCAG-checked, and whisper-soft (radial top wash + single accent hairline). Keep quote verification quiet (subtle check icon + source footer note, **no loud green badges inside quotes**).
  - Do **not** repeat the same Scene Notes across Hero, Highlights, and Archive on default `/` scroll.
  - Gate `@view-transition` behind `@media (prefers-reduced-motion: no-preference)` and keep `viewTransitionName` unique per rendered page.
- For responsive multi-column grids, use `grid-cols-1 lg:grid-cols-12` with `min-w-0 lg:col-span-*` — never bare `grid-cols-12` with wide `gap-*` or `col-span-12` inside `grid-cols-1`, which creates implicit columns and `390px` mobile overflow.

## Engineering Principles
- Follow **SOLID**, **YAGNI**, and **KISS**. Keep modules small, cohesive, and clear at boundaries.
- Document **CAP trade-offs** explicitly: Postgres (strong consistency) owns notes, credits, verification status, approvals, and workflow checkpoints; external APIs (Deepgram/Groq, Gemini) fail gracefully with bounded retries and clear draft states.
- **Offload heavy compute** to cloud APIs. Do not require local GPU or heavy local ML inference during dev or demo.
- Budget guardrail: stay within **$0–$20/mo** using free tiers and GitHub Student Developer Pack credits.
- On Windows local dev, run FastAPI via `backend/run_dev.py` (`SelectorEventLoop`) instead of bare `uvicorn`, so `AsyncPostgresSaver` stays active instead of silently falling back to `MemorySaver`.
- Stay under Supabase free-tier's **15-client Session Pooler cap**: keep SQLAlchemy at `pool_size=4, max_overflow=2` and LangGraph `AsyncConnectionPool` at `min_size=1, max_size=2` (always set `min_size <= max_size` because `psycopg_pool` defaults `min_size=4`). Verify `AsyncPostgresSaver` startup succeeds with no fallback warning after touching pool config.
- For Postgres `StringArrayType` tag filtering (`SceneNote.tags`), use explicit `op("@>", return_type=Boolean())(literal([tag], type_=ARRAY(Text())))` — never `.contains([tag])`, which compiles to broken `LIKE` SQL on Postgres.
- Send Langfuse Cloud traces via **v4 OTLP/HTTP** (`POST {host}/api/public/otel/v1/traces`, `x-langfuse-ingestion-version: 4`) to the matching region host (`https://us.cloud.langfuse.com`), with redacted/truncated I/O (`LANGFUSE_CAPTURE_CONTENT`).
- Keep default Gemini drafting on an active model (`gemini-3.5-flash-lite`, not retired `gemini-2.5-flash`), and remember that `POST /api/submissions` and `retry-draft` run through the Postgres-backed worker queue (`202 Accepted`) with 3-phase short DB sessions.

## Collaboration & Code Comments
- Add short, plain-English `#` comments in code explaining *why* non-obvious helpers, types, or database tricks exist so the code is easy to read and learn from.
- After completing a task, briefly explain what was built and how the pieces connect (avoid rushing past concepts silently).
- For UI changes, verify real rendered screenshots at desktop (`1440px`) and mobile (`390px`) in **both Light and Dark mode** before calling the work done — passing lint/build alone does not prove visual quality.
- Before committing, inspect `git diff --cached --name-only` to ensure temp build dirs (`.next-verify*`), `.env*`, `docs/architecture/`, and `.obsidian/` are never staged.
- Match exact CI commands before pushing: in `backend/`, run `ruff check .`, bare `mypy` (checks both `app` and `tests`, not just `app scripts`), and `pytest`; in `frontend/`, run `npm run typecheck` and an isolated `NEXT_DIST_DIR=.next-verify npm run build` (then remove `.next-verify` and restore `tsconfig.json`).

## Local Architecture Vault (Obsidian)
- Whenever we add features, change system behavior or flows, or make design/architecture decisions, keep the local Obsidian vault in `docs/architecture/` up to date (build status in `00 - Start Here.md`, relevant C4/flow/ER diagrams, `05 - Glossary & Design Decisions.md`, and `Cinerata System Map.canvas`).
- Keep `docs/architecture/` and `.obsidian/` in `.gitignore` — never commit or push the Obsidian vault.
- When editing Mermaid diagrams in `docs/architecture/`, avoid reserved node IDs (like `graph`, `end`, `subgraph`, `class`) and keep canvas layouts spaced out with zero overlaps.
