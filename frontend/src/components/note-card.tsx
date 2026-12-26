import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";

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
  has_video?: boolean;
  has_comparison?: boolean;
  accent_light?: string | null;
  accent_dark?: string | null;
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
    has_video: note.has_video ?? false,
    has_comparison: note.has_comparison ?? false,
    accent_light: note.accent_light ?? null,
    accent_dark: note.accent_dark ?? null,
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
    has_video: item.has_video ?? false,
    has_comparison: item.has_comparison ?? false,
    accent_light: item.accent_light ?? null,
    accent_dark: item.accent_dark ?? null,
    source_name: item.source_name ?? null,
    quote: item.quote,
    start_ms: item.start_ms,
  };
}

interface NoteCardProps {
  note: DisplayNoteItem;
  variant: "featured" | "editorial" | "list" | "contact";
  /** Disable view-transition-name when a note could appear on multiple shelves. */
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
      <article className="editorial-entry pb-12">
        <Link href={href} className="group grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-7">
            <EditorialImage
              src={note.cover_url}
              isPoster={note.cover_is_poster}
              priority
              alt={`${note.film_title} — ${note.title}`}
              department={note.department}
              filmTitle={filmLine}
              style={frameVt ? { viewTransitionName: frameVt } : undefined}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
              {note.has_video && (
                <span className="inline-flex items-center gap-1 text-accent">
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  Video
                </span>
              )}
              <span className="text-ink">{deptLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{budgetLabel}</span>
              {note.start_ms != null && note.start_ms > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{msToMmss(note.start_ms)}</span>
                </>
              )}
            </div>

            <h2
              style={titleVt ? { viewTransitionName: titleVt } : undefined}
              className="editorial-title-link font-display text-[clamp(1.85rem,3vw,2.55rem)] font-medium leading-[1.08] tracking-[-0.025em] text-ink text-balance"
            >
              {note.title}
            </h2>

            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
              {filmLine}
            </p>

            {note.quote ? (
              <p className="mt-1 font-display text-[1.08rem] italic leading-[1.55] text-ink/85 line-clamp-3">
                &ldquo;{note.quote}&rdquo;
              </p>
            ) : (
              <p className="max-w-[48ch] text-[0.95rem] leading-[1.6] text-muted">
                {note.problem}
              </p>
            )}

            <span className="mt-2 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors group-hover:text-accent">
              {note.has_video ? "Watch breakdown" : "Read note"}
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
            </span>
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
          className="grid grid-cols-12 items-baseline gap-3 py-4 transition-colors duration-150 hover:text-accent sm:gap-4"
        >
          <span
            style={titleVt ? { viewTransitionName: titleVt } : undefined}
            className="editorial-title-link col-span-12 font-display text-xl font-medium leading-snug text-ink sm:col-span-5"
          >
            {note.has_video && (
              <Play
                className="mr-2 inline h-3 w-3 -translate-y-0.5 fill-current text-accent"
                aria-hidden="true"
              />
            )}
            {note.title}
          </span>
          <span className="col-span-5 font-mono text-[11px] uppercase tracking-[0.05em] text-muted sm:col-span-3">
            {filmLine}
          </span>
          <span className="col-span-4 font-mono text-[11px] uppercase tracking-[0.05em] text-ink sm:col-span-2">
            {deptLabel}
          </span>
          <span className="col-span-3 whitespace-nowrap text-right font-mono text-[11px] uppercase tracking-[0.05em] text-muted tabular-nums sm:col-span-2">
            {budgetLabel}
          </span>
        </Link>
      </article>
    );
  }

  if (variant === "contact") {
    return (
      <article className="editorial-entry">
        <Link href={href} className="group block">
          <EditorialImage
            src={note.cover_url}
            isPoster={note.cover_is_poster}
            alt={`${note.film_title} — ${note.title}`}
            department={note.department}
            filmTitle={filmLine}
            className="mb-3"
            style={frameVt ? { viewTransitionName: frameVt } : undefined}
          />
          <div className="mb-1 flex items-baseline justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
            <span className="truncate">{filmLine}</span>
            <span className="inline-flex shrink-0 items-center gap-1">
              {note.has_video && <Play className="h-2.5 w-2.5 fill-current text-accent" aria-hidden="true" />}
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
    <article className="editorial-entry">
      <Link href={href} className="group block">
        <EditorialImage
          src={note.cover_url}
          isPoster={note.cover_is_poster}
          alt={`${note.film_title} — ${note.title}`}
          department={note.department}
          filmTitle={filmLine}
          className="mb-4"
          style={frameVt ? { viewTransitionName: frameVt } : undefined}
        />

        <div className="mb-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
          {note.has_video && (
            <span className="inline-flex items-center gap-1 text-accent">
              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              Video
            </span>
          )}
          <span className="text-ink">{deptLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{filmLine}</span>
        </div>

        <h3
          style={titleVt ? { viewTransitionName: titleVt } : undefined}
          className="editorial-title-link mb-2 font-display text-[clamp(1.35rem,2vw,1.7rem)] font-medium leading-[1.18] tracking-[-0.02em] text-ink text-balance"
        >
          {note.title}
        </h3>

        {note.quote ? (
          <p className="font-display text-[0.98rem] italic leading-relaxed text-muted line-clamp-2">
            &ldquo;{note.quote}&rdquo;
          </p>
        ) : (
          <p className="max-w-[58ch] text-[0.9375rem] leading-[1.55] text-muted line-clamp-2">
            {note.problem}
          </p>
        )}
      </Link>
    </article>
  );
}
