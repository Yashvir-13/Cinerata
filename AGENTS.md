# SpottingRoom — Project Rules

## Voice & Copy (Non-Negotiable)
- Write in plain, direct, human filmmaking language on every page, button, tooltip, error, and doc.
- **No AI jargon, no hype, no poetic subtitles.** Never say "AI-powered", "autonomous orchestration", "unlock", "seamless", "elevate", or "redefining visual storytelling".
- Use plain names for plain things: **Film**, **Cut**, **Scene**, **Sound Cues**, **Export**, **Guide**.

## Product Ethics
- Strictly **supportive and non-generative**. Never generate synthetic audio, video, or scripts.
- Every automated suggestion stays inspectable, tied to concrete evidence (timestamp, transcript line, audio metric), and requires human review before final export.

## UI & Design Standards
- Support **both Light and Dark mode** with a smooth toggle respecting OS preference. Keep the video player cleanly framed in both themes.
- Use refined, highly readable typography (`Newsreader` for understated headings, `Inter` for UI/body, `JetBrains Mono` with `tabular-nums` for timecodes).
- Include tasteful modern motion, hover states, loading skeletons/transitions, and smooth scroll behavior while respecting `prefers-reduced-motion`.
- **Do not hand-roll solved UI/media primitives.** Use proven libraries (`shadcn/ui` / Radix, `TanStack Table`, `wavesurfer.js`, `lucide-react`, `motion`) and follow **Modern Web Guidance** for native dialogs, popovers, responsive tables, color scheme, and accessibility.
- Maintain a built-in **`Guide`** page explaining filmmaking and sound post-production concepts in plain English for beginners.

## Engineering Principles
- Follow **SOLID**, **YAGNI**, and **KISS**. Keep modules small, cohesive, and explicit at boundaries.
- Document **CAP trade-offs** explicitly: Postgres (strong consistency) owns cues, reviews, re-conform lineage, and workflow checkpoints; Cloudflare R2 owns durable media blobs; external APIs (Gemini, Deepgram/Groq, Freesound, Jamendo) fail gracefully with idempotent retries and clear partial states.
- **Offload heavy compute** to cloud APIs and serverless workers (Modal). Do not require local GPU or heavy local ML inference during dev or demo.
- Budget guardrail: stay within **$0–$20/mo** using free tiers and GitHub Student Developer Pack credits.
