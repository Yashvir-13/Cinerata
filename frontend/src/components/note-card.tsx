import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { EditorialImage } from "./editorial-image";
import {
  formatBudgetTier,
  formatDepartment,
  msToMmss,
  safeViewTransitionName,
} from "@/lib/format";
import type { NoteSummary, SearchResultItem } from "@/lib/types";

export interface DisplayNoteItem {
  id: string;
  slug: string;
  title: string;
  department: string;
  problem: string;
  film_title: string;
  film_year?: number | null;
  budget_tier: string;
  cover_url?: string | null;
  cover_is_poster?: boolean;
  quote_count?: number;
  media_count?: number;
  tags?: string[];
  quote?: string | null;
  quote_speaker?: string | null;
  quote_speaker_role?: string | null;
  source_name?: string | null;
  start_ms?: number | null;
  contributor_verified?: boolean;
  submitted_by_kind?: string;
}

export function fromNoteSummary(note: NoteSummary): DisplayNoteItem {
  return {
    id: note.id,
    slug: note.slug,
    title: note.title,
    department: note.department,
    problem: note.problem,
    film_title: note.film_title,
    film_year: note.film_year,
    budget_tier: note.budget_tier,
    cover_url: note.cover_url ?? note.poster_url ?? null,
    cover_is_poster: note.cover_is_poster ?? false,
    quote_count: note.quote_count,
    media_count: note.media_count,
    tags: note.tags,
    quote: note.lead_quote?.quote ?? null,
    quote_speaker: note.lead_quote?.speaker ?? null,
    quote_speaker_role: note.lead_quote?.speaker_role ?? null,
    source_name: note.lead_quote?.source_name ?? note.source_name ?? null,
    start_ms: note.lead_quote?.start_ms ?? null,
    contributor_verified: note.contributor_verified,
    submitted_by_kind: note.submitted_by_kind,
  };
}

export function fromSearchResult(item: SearchResultItem): DisplayNoteItem {
  return {
    id: item.scene_note_id,
    slug: item.slug,
    title: item.title,
    department: item.department,
    problem: item.snippet,
    film_title: item.film_title,
    film_year: item.film_year ?? null,
    budget_tier: item.budget_tier,
    cover_url: item.cover_url ?? item.poster_url ?? null,
    cover_is_poster: item.cover_is_poster ?? false,
    quote: item.quote,
    start_ms: item.start_ms,
  };
}

interface NoteCardProps {
  note: DisplayNoteItem;
  variant: "featured" | "editorial" | "list" | "contact";
  /** Disable view-transition-name on duplicate shelves so names stay unique per page. */
  enableViewTransition?: boolean;
}

export function NoteCard({ note, variant, enableViewTransition = true }: NoteCardProps) {
  const href = `/notes/${encodeURIComponent(note.slug)}`;
  const deptLabel = formatDepartment(note.department);
  const budgetLabel = formatBudgetTier(note.budget_tier);
  const filmLine = `${note.film_title}${note.film_year ? ` (${note.film_year})` : ""}`;
  const titleVt = enableViewTransition ? safeViewTransitionName("note-title", note.slug) : undefined;
  const frameVt = enableViewTransition ? safeViewTransitionName("note-frame", note.slug) : undefined;

  if (variant === "featured") {
    return (
      <article className="editorial-entry border-b border-hairline pb-12">
        <Link href={href} className="group grid grid-cols-12 items-start gap-8 lg:gap-10">
          <div className="col-span-12 lg:col-span-7">
            <EditorialImage
              src={note.cover_url}
              isPoster={note.cover_is_poster}
              priority
              alt={`${note.film_title} — ${note.title}`}
              department={note.department}
              filmTitle={filmLine}
              className="p-3"
              style={frameVt ? { viewTransitionName: frameVt } : undefined}
            />
          </div>

          <div className="col-span-12 flex flex-col justify-between gap-6 pt-1 lg:col-span-5">
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="bg-ink px-1.5 py-0.5 font-mono text-xs uppercase tracking-[0.06em] text-bg dark:bg-accent dark:text-on-accent">
                    {deptLabel}
                  </span>
                  {note.contributor_verified && note.submitted_by_kind === "filmmaker" && (
                    <span className="inline-flex items-center gap-1 bg-verified-bg px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.05em] text-verified-ink">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Verified Crew
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
                  {budgetLabel}
                  {note.start_ms != null && note.start_ms > 0 ? ` · ${msToMmss(note.start_ms)}` : ""}
                </span>
              </div>

              <h2
                style={titleVt ? { viewTransitionName: titleVt } : undefined}
                className="editorial-title-link mb-4 font-display text-[clamp(1.85rem,3vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.025em] text-ink text-balance w-fit"
              >
                {note.title}
              </h2>

              <div className="mb-5 font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
                {filmLine}
              </div>

              {note.quote ? (
                <blockquote className="mt-4 border-l-2 border-accent pl-4">
                  <p className="font-display text-[1.05rem] italic leading-[1.6] text-ink line-clamp-4">
                    &ldquo;{note.quote}&rdquo;
                  </p>
                  {(note.quote_speaker || note.source_name) && (
                    <footer className="mt-2 font-mono text-[11px] uppercase tracking-[0.05em] text-muted">
                      {[
                        note.quote_speaker && note.quote_speaker_role
                          ? `${note.quote_speaker}, ${note.quote_speaker_role}`
                          : note.quote_speaker,
                        note.source_name,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </footer>
                  )}
                </blockquote>
              ) : (
                <p className="max-w-[48ch] text-[1.0625rem] leading-[1.65] text-muted">
                  {note.problem}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-hairline pt-5">
              <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-accent underline-offset-4">
                Read note
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
                {[
                  note.quote_count
                    ? `${note.quote_count} ${note.quote_count === 1 ? "QUOTE" : "QUOTES"}`
                    : null,
                  note.media_count
                    ? `${note.media_count} ${note.media_count === 1 ? "FRAME" : "FRAMES"}`
                    : null,
                  !note.quote_count && !note.media_count && note.tags?.length
                    ? note.tags.slice(0, 2).join(" · ")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>
        </Link>
      </article>
    );
  }

  if (variant === "list") {
    return (
      <article className="editorial-entry">
        <Link
          href={href}
          className="grid grid-cols-12 items-baseline gap-3 px-2 py-4 transition-colors duration-150 hover:bg-mat sm:gap-4"
        >
          <span
            style={titleVt ? { viewTransitionName: titleVt } : undefined}
            className="editorial-title-link col-span-12 font-display text-xl font-medium leading-snug text-ink sm:col-span-6"
          >
            {note.title}
          </span>
          <span className="col-span-6 font-mono text-xs uppercase tracking-[0.05em] text-muted sm:col-span-3">
            {filmLine}
          </span>
          <span className="col-span-4 font-mono text-xs uppercase tracking-[0.05em] text-ink sm:col-span-2">
            {deptLabel}
          </span>
          <span className="col-span-2 text-right font-mono text-xs uppercase tracking-[0.05em] text-muted tabular-nums sm:col-span-1">
            {note.start_ms != null && note.start_ms > 0
              ? msToMmss(note.start_ms)
              : budgetLabel.split(" ")[0]}
          </span>
        </Link>
      </article>
    );
  }

  if (variant === "contact") {
    return (
      <article className="editorial-entry">
        <Link href={href} className="group block">
          {/* Generous passe-partout matte framing for archival contact-sheet feel */}
          <EditorialImage
            src={note.cover_url}
            isPoster={note.cover_is_poster}
            alt={`${note.film_title} — ${note.title}`}
            department={note.department}
            filmTitle={filmLine}
            className="mb-3.5 bg-mat p-4 sm:p-5"
            style={frameVt ? { viewTransitionName: frameVt } : undefined}
          />
          <div className="meta-bracket mb-2 flex items-baseline justify-between gap-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
            <span className="truncate">{filmLine}</span>
            <span className="shrink-0">
              {note.start_ms != null && note.start_ms > 0 ? msToMmss(note.start_ms) : deptLabel}
            </span>
          </div>
          <h3 className="editorial-title-link line-clamp-2 font-display text-[1.15rem] font-medium leading-snug text-ink">
            {note.title}
          </h3>
        </Link>
      </article>
    );
  }

  return (
    <article className="editorial-entry pt-2">
      <Link href={href} className="group block">
        <div className="meta-bracket mb-3.5 flex items-center justify-between gap-3 py-2">
          <span className="truncate font-mono text-[11px] uppercase tracking-[0.07em] text-ink">
            {deptLabel} · {budgetLabel}
          </span>
          <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
            {note.source_name ||
              (note.start_ms != null && note.start_ms > 0 ? msToMmss(note.start_ms) : filmLine)}
          </span>
        </div>

        <EditorialImage
          src={note.cover_url}
          isPoster={note.cover_is_poster}
          alt={`${note.film_title} — ${note.title}`}
          department={note.department}
          filmTitle={filmLine}
          className="mb-4"
          style={frameVt ? { viewTransitionName: frameVt } : undefined}
        />

        <h3
          style={titleVt ? { viewTransitionName: titleVt } : undefined}
          className="editorial-title-link mb-2 font-display text-[clamp(1.4rem,2.1vw,1.8rem)] font-medium leading-[1.18] tracking-[-0.02em] text-ink text-balance w-fit"
        >
          {note.title}
        </h3>

        <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
          {filmLine}
        </div>

        {note.quote ? (
          <blockquote className="mt-3 border-l-2 border-accent pl-3.5">
            <p className="font-display text-[1rem] italic leading-relaxed text-ink line-clamp-3">
              &ldquo;{note.quote}&rdquo;
            </p>
            {(note.quote_speaker || note.source_name) && (
              <footer className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.05em] text-muted">
                {[
                  note.quote_speaker && note.quote_speaker_role
                    ? `${note.quote_speaker}, ${note.quote_speaker_role}`
                    : note.quote_speaker,
                  note.source_name,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </footer>
            )}
          </blockquote>
        ) : (
          <p className="max-w-[58ch] text-[0.9375rem] leading-[1.55] text-muted">
            {note.problem}
          </p>
        )}
      </Link>
    </article>
  );
}
