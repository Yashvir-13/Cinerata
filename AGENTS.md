# Cinerata — Project Rules

## Voice & Copy (Non-Negotiable)
- Write in plain, direct, human filmmaking language on every page, button, tooltip, error, and doc.
- **No AI jargon, no hype, no poetic subtitles.** Never say "AI-powered", "autonomous orchestration", "unlock", "seamless", "elevate", or "redefining visual storytelling".
- Use plain names for plain things: **Film**, **Scene**, **Note**, **Problem**, **Fix**, **Submit**, **Search**, **Guide**.

## Product Ethics
- Strictly **supportive and grounded in real filmmakers' words**. Never invent filmmaker opinions or generate synthetic scenes/scripts.
- Every quote and timestamp in a Scene Note must be verified against the original source transcript or audio and approved by a human before publishing.
- Credit every filmmaker, department head, and original source video/interview clearly with links back.

## UI & Design Standards
- Support **both Light and Dark mode** with a smooth toggle respecting OS preference.
- Use refined, highly readable typography (`Newsreader` for headings, `Inter` for UI/body, `JetBrains Mono` with `tabular-nums` for timestamps).
- Include tasteful modern animations, transitions, loading states, hover effects, and smooth scrolling while respecting `prefers-reduced-motion`.
- **Do not hand-roll solved UI primitives.** Use proven libraries (`shadcn/ui` / Radix, `lucide-react`, `motion`, etc.) and follow **Modern Web Guidance** for dialogs, popovers, forms, color scheme, and accessibility.
- Maintain a built-in **`Guide`** page explaining filmmaking basics and crew roles in plain English for beginners.
- **UI/UX design status:** Approved editorial system locked in Stitch (`Archival Print` Light + `Screening Room` Dark, sharp `0px–2px` gallery geometry, `1px` hairlines).

## Engineering Principles
- Follow **SOLID**, **YAGNI**, and **KISS**. Keep modules small, cohesive, and clear at boundaries.
- Document **CAP trade-offs** explicitly: Postgres (strong consistency) owns notes, credits, verification status, approvals, and workflow checkpoints; external APIs (Deepgram/Groq, Gemini) fail gracefully with bounded retries and clear draft states.
- **Offload heavy compute** to cloud APIs. Do not require local GPU or heavy local ML inference during dev or demo.
- Budget guardrail: stay within **$0–$20/mo** using free tiers and GitHub Student Developer Pack credits.

## Collaboration & Code Comments
- Add short, plain-English `#` comments in code explaining *why* non-obvious helpers, types, or database tricks exist so the code is easy to read and learn from.
- After completing a task, briefly explain what was built and how the pieces connect (avoid rushing past concepts silently).

## Local Architecture Vault (Obsidian)
- Whenever we add features, change system behavior or flows, or make design/architecture decisions, keep the local Obsidian vault in `docs/architecture/` up to date (build status in `00 - Start Here.md`, relevant C4/flow/ER diagrams, `05 - Glossary & Design Decisions.md`, and `Cinerata System Map.canvas`).
- Keep `docs/architecture/` and `.obsidian/` in `.gitignore` — never commit or push the Obsidian vault.
- When editing Mermaid diagrams in `docs/architecture/`, avoid reserved node IDs (like `graph`, `end`, `subgraph`, `class`) and keep canvas layouts spaced out with zero overlaps.
