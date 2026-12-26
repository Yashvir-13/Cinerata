# Cinerata — Cinema-Craft Redesign Specification

**Date:** 2026-12-25
**Status:** Draft (Pending Review)
**Supersedes:** Boxed Stitch v2 layout direction in `2026-12-25-cinerata-next-session-plan.md`
**Companion Rules:** [AGENTS.md](../../../AGENTS.md) · [2026-12-22-cinerata-design.md](2026-12-22-cinerata-design.md)

---

## 1. Why We Are Redesigning

Cinerata already has working search, auth, TMDB lookup, and 8 published Scene Notes — yet it still misses the mark both **functionally** and **aesthetically**:

1. **All 8 live Scene Notes are text-only quotes with generic movie posters.** Zero playable video embeds, zero clickable `[MM:SS]` timestamp jumps, and zero Before/After comparisons appear on any published note.
2. **Wireframe box-inside-box clutter.** Almost every still, card, button, filter, and sidebar sits inside stacked `1px` borders and padded matte rectangles (`bg-mat p-2`), making the site feel like a spreadsheet or early draft rather than a cinema publication.
3. **Loud green `Verified quote` badges break reading immersion** inside director quotes.
4. **Homepage repeats the same 8 notes across 4 shelves** (Spotlight, Latest Notes, Low Budget Notes, Archive).
5. **Surface & texture polish misses the mark.** The static grain overlay sits at `z-index: 40` *on top of* photographs and text, washing out contrast instead of sitting gently behind open margins.
6. **Concrete bugs discovered during live audit:** Windows `ProactorEventLoop` silently falls back to `MemorySaver` instead of `AsyncPostgresSaver`; `"Blender Foundation"` appears as a person under `/people`; `#archive` lacks `scroll-margin-top`; List View truncates `"LOW BUDGET"` to `"LOW"`; header theme button flashes `"Theme"` before hydration; footer nav wraps `"GUIDE"` onto a lone line at narrower desktop widths; mobile dark-mode drawer scrim looks washed out; `Copy quote` wraps awkwardly; `@view-transition` is not gated behind `prefers-reduced-motion: no-preference`.

---

## 2. Locked Decisions

| Area | Decision |
| :--- | :--- |
| **Core Identity** | Living cinema-craft publication first (playable timestamped video breakdowns + visual comparisons) where search and intake workflows run quietly behind the scenes. |
| **Visual Language** | Borderless, image-led cinema magazine (*MUBI Notebook* / *Criterion Current* feel, adapted — never copied). Zero nested boxes around stills. Drop generic Stitch boxed templates. |
| **Typography** | Keep **`Newsreader`** (headlines & quotes), **`Inter`** (body prose & UI), **`JetBrains Mono`** with `tabular-nums` (timestamps, scene slugs, quiet metadata). |
| **Color & Tactile Soul** | **Dark (`#0B0B0C` obsidian, `#111113` subtle surface, `#F3EFE8` ivory ink, `#E5A93C` amber accent)** and **Light (`#F8F6F2` warm cotton, `#FFFFFF` surface, `#141311` charcoal ink, `#C83E2B` vermilion accent)**. Move `.film-grain-overlay` to **`z-index: 0`** behind content so stills stay razor sharp. |
| **Homepage (`/`)** | **Full-bleed `100vw` cinema hero** (bottom gradient scrim + overlaid `Newsreader` headline, quote/credit, quiet manual slide controls) → **clean Search bar** → **ONLY 2 non-repeating sections:** (1) **Curated Video & Scene Highlights**, (2) **Full Archive**. Zero duplicate notes on default view. |
| **Note Reading Page (`/notes/[slug]`)** | Full-bleed `16:9` top media (playable `VideoEmbed` or crisp unaltered backdrop / Article Source band), centered `68ch` essay, quiet pull-quotes (**remove green `Verified quote` pills** — use a tiny subtle checkmark icon + tooltip + source footer line), and an open borderless metadata rail/footer. |
| **Per-Film Accent (LUT Tone)** | Optional hand-curated `{ accent_light, accent_dark }` stored on `films`. Applied *whisper-soft* on `/notes/[slug]` only: (a) 6–10% radial ambient wash behind the hero band, (b) single quiet accent (active timestamp pill, quote left hairline, progress line, hover underline). **Never** filters/alters TMDB artwork, never pixel-scrapes images, keeps 95% of page on `#0B0B0C` / `#F8F6F2` with WCAG 4.5:1 contrast. |
| **Header & Brand Mark** | Floating translucent header over the full-bleed hero on `/`, transitioning smoothly to frosted/solid on scroll. Clean `Newsreader` wordmark paired with a minimal frame-corner SVG `<BrandMark />`. |
| **Motion Stack** | Use already-installed **`Lenis`** (with `#archive` offset & reduced-motion cleanup), **`motion` v12** (hero scroll parallax, `AnimatePresence` cross-fade + one-shot `scale: 1.03 → 1.0` settle, `whileInView` subtle rises, `layoutId` active underlines), native CSS scroll-driven progress hairline, and `@view-transition` gated inside `@media (prefers-reduced-motion: no-preference)`. No WebGL/Three.js. |
| **Content Expansion** | Keep all 8 current published notes and expand with: (a) **3–4 real official YouTube timestamped video breakdowns** verified via `youtube-transcript-api` captions (`[MM:SS]` jumps live in `VideoEmbed`), and (b) **1–2 CC-BY Blender Open Movie Before/After comparison pairs** (`BeforeAfterSlider` live on real Scene Notes). |
| **Other Pages** | Apply the same borderless editorial grammar to `/films`, `/films/[id]`, `/people`, `/people/[id]`, `/guide`, `/guide/[topic]`, `/submit`, `/drafts/[id]`, `/review`, `/login`, and `/account`. |

---

## 3. Data & Backend Changes

### 3.1 Per-Film Accent Columns (`0007_film_lut_accents.py`)
- Add nullable `accent_light TEXT` and `accent_dark TEXT` on `films` (validated hex strings like `#8F5A2B` / `#E0A96D`, checked by backend schema + safe fallback to global vermilion/amber when null).
- Expose `accent_light` and `accent_dark` on `NoteDetailOut`, `FilmDetail`, and `GET /api/films`.
- Populate hand-curated WCAG-checked accents for the seeded films (*Dune: Part One*, *Avatar: The Way of Water*, *Hail, Caesar!*, *Sound of Metal*, *Wuthering Heights*, *Cosmos Laundromat*, plus newly added video-breakdown films).

### 3.2 Real Crew Filtering (`/api/people`)
- Add optional `kind` or exclude non-person studio/org credits such as `"Blender Foundation"` from `/people` (keeping them credited on the film page itself, e.g., as production org / credit line, without pretending a studio is a person with monogram `"BF"`).

### 3.3 Windows `AsyncPostgresSaver` Checkpointer
- `uvicorn` creates its `ProactorEventLoop` before importing `app.main`, so setting `WindowsSelectorEventLoopPolicy()` inside `app/main.py` runs too late.
- Fix by adding a small `backend/run_dev.py` entrypoint that sets `WindowsSelectorEventLoopPolicy()` *before* `uvicorn.run(...)` and updating local run docs in `README.md` (keeping the graceful `MemorySaver` fallback for SQLite unit tests or bare `uvicorn` invocations).

### 3.4 Seed Content Expansion (`backend/scripts/publish_video_notes.py`)
- Curate **3–4 real, public official YouTube filmmaking breakdowns** (e.g. Blender Studio Open Movie breakdowns, official festival/DP Q&As with English captions enabled). Pull real timestamped captions using `fetch_youtube_captions()`, verify every verbatim quote and `start_ms` against the caption transcript before inserting, and credit speaker, role, channel/publication, and URL.
- Add **1–2 real Before/After visual comparison pairs** using CC-BY Blender Foundation stills (`frontend/public/images/open-movies/` or verified Wikimedia/Blender Studio frames listed in `CREDITS.md`) so `BeforeAfterSlider` runs live on published Scene Notes.
- Zero synthetic quotes, zero AI-generated images, zero scraped copyrighted articles.

---

## 4. Frontend Architecture & Component Design

### 4.1 Global Styles & Motion (`globals.css`, `providers.tsx`, `brand-mark.tsx`)
- Switch Light/Dark tokens to `#F8F6F2` / `#FFFFFF` / `#141311` and `#0B0B0C` / `#111113` / `#F3EFE8`.
- Move `.film-grain-overlay` to `z-index: 0` with `opacity: 0.025` (light) / `0.03` (dark) behind `<div className="relative z-10">` app shell so stills and text remain 100% crisp.
- Wrap `@view-transition { navigation: auto; }` inside `@media (prefers-reduced-motion: no-preference)`.
- Add `scroll-margin-top: 5rem;` on `#archive` and section anchors.
- Add a clean `Lenis` anchor handler (or global click listener for `#hash` links) so scrolling to `#archive` lands cleanly below the sticky header.
- Render a minimal 20×20 viewfinder corner `<svg>` inside `BrandMark`.
- Fix `ThemeToggle` hydration mismatch (use CSS/icon slot without rendering literal `"THEME"` flash) and stabilize `⌘K` badge width.

### 4.2 Homepage (`/`, `browse-client.tsx`, `spotlight-carousel.tsx`, `editorial-image.tsx`, `note-card.tsx`)
- **Full-bleed Hero (`100vw`, ~76–84vh capped cleanly between `560px` and `780px`):**
  - Unbordered edge-to-edge `16:9` widescreen backdrop/still with `useScroll`/`useTransform` vertical parallax.
  - Bottom directional gradient scrim (`from-[#0B0B0C]/92 via-[#0B0B0C]/45 to-transparent`) so ivory text stays high-contrast in *both* Light and Dark modes.
  - Overlaid film meta (`Department · Budget · Film (Year)`), oversized `Newsreader` headline or pull-quote, attribution, `Read note →`, and quiet slide controls (`1 / 4`, slim progress ticks, minimal icon arrows — zero boxed borders).
  - `AnimatePresence mode="wait"` cross-fade + subtle one-shot `scale: 1.03 → 1.0` settle.
- **Clean Search Bar** sits directly beneath the hero (minimal bottom hairline input, single search icon, clean action button — zero heavy box frame).
- **Only 2 non-repeating sections on default view:**
  1. **Highlights (Curated Video & Scene Breakdowns):** 4 distinct notes *excluding Hero slide 1*. Prioritizes notes with playable video embeds or Before/After pairs. Asymmetric editorial layout with unbordered edge-to-edge `16:9` stills.
  2. **Archive:** Remaining notes *excluding Hero slide 1 + Highlights* (or all matching notes when filtering/searching — so search always searches the entire library!). Smooth `layoutId` department indicator, full `"Low Budget"` label in List View, unboxed Contact Sheet grid, clean `Load more notes`.
- **View Transition Names:** Keep `viewTransitionName` only on the Archive/single-instance note card titles/frames so duplicate names can never occur.

### 4.3 Note Reading Page (`/notes/[slug]`, `note-breakdown-client.tsx`, `video-embed.tsx`, `sticky-tech-rail.tsx`)
- **Per-film CSS custom properties:** Apply `--note-accent` and `--note-wash` on `<article>` (computed from `accent_light` / `accent_dark` with fallback to `--accent`).
- **Ambient top wash:** Subtle radial gradient (`6–10%` opacity) behind the hero band fading cleanly into `--bg`.
- **Full-bleed media frame:** Zero nested `bg-mat p-3` borders. If video embed exists, crisp cinema-black poster facade + centered minimal play button + clickable `[MM:SS]` timestamp jump strip underneath. If article source, clean unboxed widescreen backdrop + slim single-line attribution & `Read original interview ↗` link.
- **Centered `68ch` essay + quiet pull-quotes:**
  - Delete loud green `Verified quote` badge.
  - Verified quotes show a tiny subtle inline check icon (`Check`, `h-3.5 w-3.5 text-muted`, `title="Checked against original source"`, `aria-label="Verified against original source"`). Unverified quotes retain a clear, calm `"Needs check"` amber text label so editors still catch them before publishing.
  - Align `Copy quote` cleanly on the attribution baseline (`flex-nowrap` on desktop, graceful wrap on narrow mobile).
- **Borderless metadata rail:** Strip `border border-hairline bg-mat p-6` box and poster box wrapper. Render clean typography rows separated only by faint single `border-b border-hairline` rules (credits, timestamps, publication, reading time, updated date, source verification note, curator actions).

### 4.4 Site Chrome & Secondary Pages
- **Header (`site-header.tsx`):** On `/`, starts transparent with light ivory text over the hero image (`data-hero-header="true"`) and smoothly transitions to frosted `--bg` with crisp ink text once scrolled past ~64px (or immediately on non-hero routes). Fix mobile dark-mode drawer scrim to dark obsidian (`bg-black/75`).
- **Footer (`site-footer.tsx`):** Keep nav links single-line (`whitespace-nowrap shrink-0`) so `"GUIDE"` never wraps onto line 2 at `1024px–1440px`. Unbox TMDB attribution cleanly while keeping exact official TMDB disclaimer.
- **`/films`, `/people`, `/guide`, `/submit`, `/login`:** Strip redundant outer cell borders (`border-t border-l` spreadsheet grids) in favor of generous whitespace, single horizontal hairlines, unbordered poster frames, and clean typographic hierarchy.

---

## 5. Verification Plan

- **Automated:**
  - Backend: `alembic upgrade head`, `ruff check .`, `mypy`, `pytest -v`, `evals/run_eval.py`.
  - Frontend: `npm run typecheck`, isolated `next build` (`NEXT_DIST_DIR=".next-verify"`), Playwright smoke suite updated for full-bleed hero, non-repeating Highlights/Archive, quiet quote verification icon, playable YouTube embed facade, and `/people` filtering.
- **Live & Visual Check (Light + Dark + `390×844` mobile):**
  - Confirm `AsyncPostgresSaver` activates (no `ProactorEventLoop` warning) via `backend/run_dev.py`.
  - Verify full-bleed hero, floating header transition on scroll, zero nested image boxes, zero green pills inside quotes, zero duplicate notes on `/` default scroll, crisp stills (grain behind images), playable YouTube `[MM:SS]` jump, live `BeforeAfterSlider` on a real Scene Note, single-line footer nav, clean `#archive` scroll offset, and zero console/hydration warnings.
