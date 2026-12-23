# SceneNotes Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Next.js editorial frontend for SceneNotes matching the approved Stitch design system (`Archival Print` Light + `Screening Room` Dark), with `/` Browse & Search, `/notes/[slug]` breakdown reader with interactive Before/After scrubber, `/submit` call-sheet studio with TMDB Film/People autocomplete and photo/clip uploads, and `/guide` hub + 6 dedicated visual `/guide/[topic]` pages.

**Architecture:** `Next.js` App Router (TypeScript) talking to the FastAPI backend via typed fetch wrappers (`src/lib/api.ts`). Styling uses Tailwind CSS + CSS custom-property design tokens from Stitch (`DESIGN.md`), `shadcn/ui` / Radix primitives (combobox, dialog, tabs, popover), `motion` animations respecting `prefers-reduced-motion`, `lucide-react` icons, and **Modern Web Guidance** patterns. No hand-rolled solved UI primitives.

**Tech Stack:** Next.js (App Router, TypeScript), Tailwind CSS, `shadcn/ui` (Radix UI / `cmdk` combobox), `motion`, `lucide-react`, `next-themes`, `Playwright` (smoke tests).

**Spec:** [2026-12-22-scenenotes-design.md](../../specs/2026-12-22-scenenotes-design.md)
**Companion Plan:** [2026-12-22-scenenotes-backend.md](./2026-12-22-scenenotes-backend.md)
**Design Reference:** `https://stitch.google.com/projects/1704441758393691311`

## Global Constraints

- **Voice & copy:** Plain, direct filmmaking words only (`Browse`, `Submit`, `Guide`, `Search`, `Film`, `Scene`, `Problem`, `What Failed`, `How We Fixed It`, `Lesson`, `Approve & Publish`). Zero AI jargon, hype, or poetic subtitles.
- **Visual tokens (strict):**
  - Light (`Archival Print`): `#F7F5F0` paper, `#EFECE6` mats, `#141413` carbon ink, `#6B6861` muted ink, `1px solid rgba(20,20,19,0.12)` hairlines, `#C83E2B` vermilion accent (sparingly).
  - Dark (`Screening Room`): `#0D0D0E` obsidian, `#161618` elevated rail, `#F2EFE9` ivory ink, `#8E8B84` muted ink, `1px solid rgba(242,239,233,0.12)` hairlines, `#E5A93C` amber accent.
  - Sharp `0px–2px` gallery frames, zero drop shadows, zero bubbly rounded pill badges; avoid generic blue CTAs.
- **Typography:** `Newsreader` (headings), `Inter` (UI/body, `62–65ch` prose measure), `JetBrains Mono` (`tabular-nums` for `[01]` indices and `02:14` timestamps).
- **Motion & surface craft:** Native **CSS View Transitions API** (shared-element `/` → `/notes/[slug]` glide and smooth Light ↔ Dark crossfade), native **CSS Scroll-Driven Animations** (`view()` / `scroll()` parallax & hairline drawing with `motion` fallback), `motion` (`layoutId`, `AnimatePresence`, drag scrubbers, SVG diagram transitions, `<MotionConfig reducedMotion="user">`), ultra-subtle (`2–3%`) static inline SVG film-grain texture overlay, hairline-matched shimmer skeletons, and optional **Lenis** inertial scroll (auto-disabled when `prefers-reduced-motion` is set). Skip heavy WebGL/Three.js, scroll-jacking, and bouncy SaaS springs.
- **Guide structure:** `/guide` is a clean index hub; **each topic has its own dedicated route** (`/guide/directing`, `/guide/camera`, `/guide/lighting`, `/guide/editing`, `/guide/sound`, `/guide/budget`) with bespoke visual diagrams and comparisons — never one cramped scroll page.
- **Attribution:** Display subtle TMDB attribution footer (`This product uses the TMDB API but is not endorsed or certified by TMDB.`) and always credit original filmmakers/source links.

## Review Focus

1. **Keyboard & screen-reader usability on Before/After scrubber and TMDB combobox** — Scrubber must work with pointer drag *and* arrow keys (`role="slider"`); combobox must support arrow navigation, `Enter`, `Escape`, and debounced loading/empty states. *(Pinned in Tasks 3 & 4.)*
2. **Unlisted indie film or crew member not on TMDB** — Combobox must offer a clean `Add unlisted film` / `Add unlisted person` option and handle empty/TMDB-down responses without blocking submission. *(Pinned in Task 4.)*
3. **Oversized or invalid photo/clip upload on `/submit`** — Show clear plain-English inline error before calling presign (`Images up to 15 MB; clips and voice notes up to 50 MB`). *(Pinned in Task 4.)*
4. **Honest empty search state** — When `/api/search` returns `results: []`, render `"No matching scene notes yet."` with a clean link to `/submit` — never fake placeholder matches. *(Pinned in Task 2.)*
5. **Light/Dark hydration flash & contrast** — Apply theme cleanly via `next-themes` (`suppressHydrationWarning`), verify WCAG AA contrast for muted ink and accent labels in both modes, and ensure zero horizontal overflow on mobile (`375px`). *(Pinned in Tasks 1 & 7.)*

## File Structure

- `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css` — Fonts, design tokens, `next-themes`, `<MotionConfig>`.
- `frontend/src/lib/{api.ts,types.ts,format.ts}` — Typed API client matching backend routes and `mm:ss` formatter.
- `frontend/src/components/{site-header.tsx,site-footer.tsx,theme-toggle.tsx,editorial-image.tsx}` — Shared chrome.
- `frontend/src/components/{search-bar.tsx,taxonomy-strip.tsx,view-toggle.tsx,note-card.tsx}` — `/` browse/search components.
- `frontend/src/components/{video-embed.tsx,before-after-slider.tsx,sticky-tech-rail.tsx}` — `/notes/[slug]` reader components.
- `frontend/src/components/{entity-combobox.tsx,media-upload-zone.tsx,draft-review-panel.tsx}` — `/submit` studio components.
- `frontend/src/components/guide/{guide-diagrams.tsx,topic-layout.tsx}` — Visual SVG/interactive diagrams for `/guide/[topic]`.
- `frontend/src/app/{page.tsx,notes/[slug]/page.tsx,submit/page.tsx,guide/page.tsx,guide/[topic]/page.tsx}` — App routes.
- `frontend/src/data/guide-topics.ts` — Well-researched plain-English content for all 6 dedicated Guide pages.
- `frontend/e2e/smoke.spec.ts` — Playwright E2E smoke tests.

---

### Task 1: Next.js Scaffold, Stitch Design Tokens, Typography & Shared Chrome

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/src/app/layout.tsx`
- Create: `frontend/src/app/globals.css`
- Create: `frontend/src/lib/types.ts`
- Create: `frontend/src/lib/format.ts`
- Create: `frontend/src/lib/api.ts`
- Create: `frontend/src/components/theme-toggle.tsx`
- Create: `frontend/src/components/site-header.tsx`
- Create: `frontend/src/components/site-footer.tsx`

**Interfaces:**
- Consumes: Backend REST API contract (`NEXT_PUBLIC_API_URL`).
- Produces: CSS tokens (`--bg`, `--mat`, `--ink`, `--muted`, `--hairline`, `--accent`), `SiteHeader` (`SceneNotes` wordmark, uppercase mono `BROWSE`, `SUBMIT`, `GUIDE`, Light/Dark toggle, `1px` bottom hairline), `SiteFooter` (attribution incl. TMDB notice), typed `api.*` client.

- [ ] **Step 1: Retrieve Modern Web Guidance guides**
  - Run: `npx.cmd -y modern-web-guidance@latest retrieve "dark-mode,dark-mode-toggle,color,accessibility,css,view-transitions,scroll-driven-animations"`
  - Read output in full before writing CSS or header components.
- [ ] **Step 2: Scaffold Next.js App Router (TypeScript + Tailwind), install `shadcn/ui` primitives (`button`, `dialog`, `popover`, `command`, `tabs`), `lucide-react`, `motion`, `next-themes`**
- [ ] **Step 3: Implement `globals.css` (Light + Dark Archival Print / Screening Room tokens, `0px–2px` geometry), `layout.tsx` (`Newsreader`, `Inter`, `JetBrains Mono` via `next/font/google`, `suppressHydrationWarning`, `<MotionConfig reducedMotion="user">`), `lib/{types,format,api}.ts`, `theme-toggle.tsx`, `site-header.tsx`, `site-footer.tsx`**
- [ ] **Step 4: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0, zero warnings/errors.
- [ ] **Step 5: Commit**
  - Run: `git add frontend; git commit -m "feat(frontend): add Next.js shell, editorial tokens, fonts, and shared chrome"`

---

### Task 2: Browse & Search Page (`/`) — Asymmetric Editorial Grid + Views

**Files:**
- Create: `frontend/src/components/search-bar.tsx`
- Create: `frontend/src/components/taxonomy-strip.tsx`
- Create: `frontend/src/components/view-toggle.tsx`
- Create: `frontend/src/components/note-card.tsx`
- Create: `frontend/src/app/page.tsx`

**Interfaces:**
- Consumes: `api.listNotes`, `api.searchNotes`, `SiteHeader`, `SiteFooter`.
- Produces: `/` with sharp `0px` search bar (`Search a problem, e.g. "dialogue echoes in an empty room"`), borderless Eyecannndy-style uppercase mono filter strip (`ALL` plus **only departments that have >= 1 published Scene Note** — never show empty filter tabs! — and budget filter), `EDITORIAL` / `LIST` / `CONTACT SHEET` view toggle, asymmetric **1-up featured lead** + **2-up hairline-divided entries** (zero card boxes/drop shadows), subtle skeleton loading state, and honest empty state *(Review Focus #4: `"No matching scene notes yet."` + link to `/submit`)*.

- [ ] **Step 1: Retrieve Modern Web Guidance for layout & transitions**
  - Run: `npx.cmd -y modern-web-guidance@latest retrieve "css-layout,responsive-design,dynamic-sort"`
- [ ] **Step 2: Build `search-bar.tsx`, `taxonomy-strip.tsx`, `view-toggle.tsx`, `note-card.tsx` (supporting `featured`, `editorial`, `list`, and `contact` variants with subtle hover underline/timestamp reveal)**
- [ ] **Step 3: Wire `src/app/page.tsx` with debounced problem search, URL query-param sync, smooth `motion` transitions between views, and honest empty state**
- [ ] **Step 4: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0.
- [ ] **Step 5: Commit**
  - Run: `git add frontend/src; git commit -m "feat(frontend): add asymmetric browse and problem search page"`

---

### Task 3: Scene Note Breakdown Page (`/notes/[slug]`)

**Files:**
- Create: `frontend/src/components/video-embed.tsx`
- Create: `frontend/src/components/before-after-slider.tsx`
- Create: `frontend/src/components/sticky-tech-rail.tsx`
- Create: `frontend/src/app/notes/[slug]/page.tsx`

**Interfaces:**
- Consumes: `api.getNoteBySlug`, `format.ts` (`msToMmss`).
- Produces: Asymmetric 2-column magazine layout — left `~64%` (`65ch` prose) with official YouTube/Vimeo embed, clickable mono timestamp buttons (`[02:14]`) seeking playback via iframe postMessage / start-time update, numbered hairline sections (`01 / PROBLEM`, `02 / WHAT FAILED`, `03 / HOW WE FIXED IT`, `04 / LESSON`) with indented filmmaker quotes, keyboard-accessible draggable **Before / After split-frame slider** *(Review Focus #1: pointer drag + `role="slider"` + Left/Right arrow keys)*, BTS/clip gallery strip, and related notes; right `~32%` sticky technical rail (film specs, active scroll-tracked chapter index, canonical crew/cast credits linking to filtered browse results, original source link).

- [ ] **Step 1: Build `video-embed.tsx` (supports YouTube/Vimeo jump-to-timestamp) and `before-after-slider.tsx` (pointer + keyboard slider)**
- [ ] **Step 2: Build `sticky-tech-rail.tsx` with `IntersectionObserver` active chapter highlight**
- [ ] **Step 3: Wire `src/app/notes/[slug]/page.tsx` (clean 404 state in plain English when slug does not exist)**
- [ ] **Step 4: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0.
- [ ] **Step 5: Commit**
  - Run: `git add frontend/src; git commit -m "feat(frontend): add scene note breakdown page with before/after slider and sticky rail"`

---

### Task 4: Submit Studio (`/submit`) — TMDB Autocomplete + Media Uploads + Draft Review

**Files:**
- Create: `frontend/src/components/entity-combobox.tsx`
- Create: `frontend/src/components/media-upload-zone.tsx`
- Create: `frontend/src/components/draft-review-panel.tsx`
- Create: `frontend/src/app/submit/page.tsx`

**Interfaces:**
- Consumes: `api.lookupFilms`, `api.lookupPeople`, `api.getFilmCredits`, `api.presignUpload`, `api.submitSource`, `api.approveNote`.
- Produces: Call-sheet split studio:
  - Left column: source tabs (`Link`, `Voice Note`, `Transcript`), **TMDB + local `EntityCombobox`** for Film (auto-filling title, year, poster, and suggested crew/cast) and Crew/Cast people *(Review Focus #1 & #2: keyboard-navigable + `Add unlisted film` / `Add unlisted person` fallback)*, and **`MediaUploadZone`** (drag-and-drop upload strip for `BEFORE`, `AFTER`, `BTS`, and short `.mp4`/`.mov` `CLIP` files with client size/type check before presigning — *Review Focus #3* — captions, and timestamp inputs).
  - Right column: **`DraftReviewPanel`** showing live editable 4-part fields (`01 Problem`, `02 What Failed`, `03 How We Fixed It`, `04 Lesson`), suggested tags, speaker quote lines with crisp monochrome badges (`✓ VERIFIED IN SOURCE` vs `! NEEDS CHECK`), and sharp vermilion/amber **`APPROVE & PUBLISH`** action.

- [ ] **Step 1: Retrieve Modern Web Guidance for forms & dialogs**
  - Run: `npx.cmd -y modern-web-guidance@latest retrieve "forms,accessible-forms,popover"`
- [ ] **Step 2: Build `entity-combobox.tsx` (using Radix/`cmdk` with debounce, local/TMDB badges, unlisted fallback, keyboard nav)**
- [ ] **Step 3: Build `media-upload-zone.tsx` (client MIME/size guard, direct presigned PUT progress bar, role selector `BEFORE|AFTER|BTS|CLIP`, caption & timestamp fields)**
- [ ] **Step 4: Build `draft-review-panel.tsx` and wire `src/app/submit/page.tsx` (clear loading stages: *Reading source → Drafting note → Checking quotes*)**
- [ ] **Step 5: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0.
- [ ] **Step 6: Commit**
  - Run: `git add frontend/src; git commit -m "feat(frontend): add submit studio with TMDB combobox, media uploads, and draft review"`

---

### Task 5: Guide Hub (`/guide`) & 6 Dedicated Visual Topic Pages (`/guide/[topic]`)

**Files:**
- Create: `frontend/src/data/guide-topics.ts`
- Create: `frontend/src/components/guide/topic-layout.tsx`
- Create: `frontend/src/components/guide/guide-diagrams.tsx`
- Create: `frontend/src/app/guide/page.tsx`
- Create: `frontend/src/app/guide/[topic]/page.tsx`

**Interfaces:**
- Consumes: `api.listNotes` (to show real matching Scene Notes at the bottom of each topic page), `BeforeAfterSlider` (Task 3).
- Produces: Clean **`/guide`** editorial hub grid linking to **6 separate static/SSR pages**:
  - `/guide/directing` — interactive **180° Axis & Blocking SVG Diagram** (toggle camera A/B valid vs crossed line!) + staging examples.
  - `/guide/camera` — **3-Frame Shot Size Strip** (`WIDE` / `MEDIUM` / `CLOSE-UP`) + interactive focal-length FOV diagram (`24mm` / `50mm` / `85mm`).
  - `/guide/lighting` — interactive **Hard Key vs Soft Fill** visual split comparison + **3-Point Lighting Overhead Diagram** (`KEY`, `FILL`, `BACK`).
  - `/guide/editing` — crisp horizontal **J-Cut**, **L-Cut**, and **Match Cut** interactive timeline diagrams.
  - `/guide/sound` — stacked **5-Track Layer Diagram** (`DIALOGUE`, `ROOM TONE`, `FOLEY`, `AMBIENCE`, `MUSIC`) with clean-vs-cluttered toggle & waveform visuals.
  - `/guide/budget` — interactive proportional bar comparison across **No Budget**, **Low**, and **Indie** shoots.
  Each topic page includes Previous / Next topic links and real matching Scene Notes below.

- [ ] **Step 1: Author `src/data/guide-topics.ts` with plain-English beginner copy and glossary terms (zero jargon dumps)**
- [ ] **Step 2: Build crisp, theme-aware (`currentColor` / CSS tokens so Light & Dark both look sharp!) interactive diagrams in `guide-diagrams.tsx` and shared `topic-layout.tsx`**
- [ ] **Step 3: Build `/guide/page.tsx` (index hub only — no giant single-page scroll!) and `/guide/[topic]/page.tsx` (`generateStaticParams` for all 6 slugs, 404 on unknown slug)**
- [ ] **Step 4: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0.
- [ ] **Step 5: Commit**
  - Run: `git add frontend/src; git commit -m "feat(frontend): add guide hub and 6 dedicated visual topic pages"`

---

### Task 6: Polish Pass (Motion, Loading Skeletons, Hover States & Responsive Audit)

**Files:**
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/app/notes/[slug]/page.tsx`
- Modify: `frontend/src/app/guide/[topic]/page.tsx`
- Create: `frontend/src/app/loading.tsx`
- Create: `frontend/src/components/skeletons.tsx`

**Interfaces:**
- Produces: Editorial hairline-matched loading skeletons (zero generic spinners), smooth scroll-reveal accents on sections/diagrams, tactile hover underlines/image scale restraints (`1.015x` max inside clipped sharp frames), and crisp mobile (`375px`) & tablet (`768px`) responsiveness.

- [ ] **Step 1: Implement `skeletons.tsx` (hairline-matched shimmer skeletons), `loading.tsx`, subtle CSS View Transitions (`view-transition-name` on note stills/titles), Scroll-Driven parallax & hairline rules, static `2–3%` film-grain overlay, and optional `Lenis` wrapper (disabled under `prefers-reduced-motion`)**
- [ ] **Step 2: Verify `prefers-reduced-motion` disables non-essential reveals/transitions cleanly, and check mobile layout across `/`, `/notes/[slug]`, `/submit`, `/guide`, `/guide/lighting`**
- [ ] **Step 3: Run `npm run typecheck; npm run build`**
  - Expected: exit code 0.
- [ ] **Step 4: Commit**
  - Run: `git add frontend/src; git commit -m "feat(frontend): add editorial loading skeletons, motion polish, and responsive tuning"`

---

### Task 7: Playwright Smoke Tests & Contrast Verification

**Files:**
- Create: `frontend/playwright.config.ts`
- Create: `frontend/e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: Running frontend + mocked/seeded API.
- Produces: Automated browser smoke suite verifying core user paths across Light and Dark modes and mobile viewport.

- [ ] **Step 1: Write `frontend/e2e/smoke.spec.ts`**
  - Test `/` renders featured lead, toggles Light ↔ Dark mode cleanly, switches `EDITORIAL` / `LIST` / `CONTACT SHEET`, and displays honest `"No matching scene notes yet."` for an unmatched query.
  - Test `/guide` links to a separate page (`/guide/lighting`), NOT a hash anchor, and diagram controls toggle cleanly.
  - Test `/submit` TMDB combobox renders suggestions and `Add unlisted film` fallback; invalid > 15 MB image shows inline error.
  - Test `/notes/[slug]` renders 4 breakdown sections and Before/After slider responds to ArrowRight key.
  - Test `375px` mobile viewport has zero horizontal overflow (`scrollWidth <= clientWidth`).
- [ ] **Step 2: Run `npx playwright test`**
  - Expected: PASS across all smoke tests.
- [ ] **Step 3: Commit**
  - Run: `git add frontend/playwright.config.ts frontend/e2e; git commit -m "test(frontend): add Playwright smoke tests for core flows and themes"`
