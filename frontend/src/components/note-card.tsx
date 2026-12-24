import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { EditorialImage } from "./editorial-image";
import {
  formatBudgetTier,
  formatDepartment,
  formatIndexNumber,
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
  index: number;
  variant: "featured" | "editorial" | "list" | "contact";
}

export function NoteCard({ note, index, variant }: NoteCardProps) {
  const href = `/notes/${encodeURIComponent(note.slug)}`;
  const idxLabel = formatIndexNumber(index);
  const deptLabel = formatDepartment(note.department);
  const budgetLabel = formatBudgetTier(note.budget_tier);
  const filmLine = `${note.film_title}${note.film_year ? ` (${note.film_year})` : ""}`;
  const titleVt = safeViewTransitionName("note-title", note.slug);
  const frameVt = safeViewTransitionName("note-frame", note.slug);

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
              style={{ viewTransitionName: frameVt }}
            />
          </div>

          <div className="col-span-12 flex flex-col justify-between gap-6 pt-1 lg:col-span-5">
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-accent tabular-nums">
                    {idxLabel}
                  </span>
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
                  {note.start_ms != null ? ` · ${msToMmss(note.start_ms)}` : ""}
                </span>
              </div>

              <h2
                style={{ viewTransitionName: titleVt }}
                className="editorial-title-link mb-4 font-display text-[clamp(1.85rem,3vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.025em] text-ink text-balance w-fit"
              >
                {note.title}
              </h2>

              <div className="mb-5 font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
                {filmLine}
              </div>

              <p className="max-w-[48ch] text-[1.0625rem] leading-[1.65] text-muted">
                {note.problem}
              </p>

              {note.quote && (
                <blockquote className="mt-5 border-l-2 border-accent pl-4">
                  <p className="font-display text-base italic leading-relaxed text-ink">
                    &ldquo;{note.quote}&rdquo;
                  </p>
                </blockquote>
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
          <span className="col-span-2 font-mono text-xs text-accent tabular-nums sm:col-span-1">
            {idxLabel}
          </span>
          <span
            style={{ viewTransitionName: titleVt }}
            className="editorial-title-link col-span-10 font-display text-xl font-medium leading-snug text-ink sm:col-span-5"
          >
            {note.title}
          </span>
          <span className="col-span-6 col-start-3 font-mono text-xs uppercase tracking-[0.05em] text-muted sm:col-span-3 sm:col-start-auto">
            {filmLine}
          </span>
          <span className="col-span-4 font-mono text-xs uppercase tracking-[0.05em] text-ink sm:col-span-2">
            {deptLabel}
          </span>
          <span className="hidden text-right font-mono text-xs uppercase tracking-[0.05em] text-muted tabular-nums sm:col-span-1 sm:block">
            {note.start_ms != null ? msToMmss(note.start_ms) : budgetLabel.split(" ")[0]}
          </span>
        </Link>
      </article>
    );
  }

  if (variant === "contact") {
    return (
      <article className="editorial-entry">
        <Link href={href} className="group block" aria-label={`${note.title} — ${filmLine}`}>
          <EditorialImage
            src={note.cover_url}
            isPoster={note.cover_is_poster}
            alt={`${note.film_title} — ${note.title}`}
            department={note.department}
            filmTitle={filmLine}
            className="mb-2.5 p-1.5"
            style={{ viewTransitionName: frameVt }}
          />
          <div className="flex items-baseline justify-between gap-3 font-mono text-xs uppercase tracking-[0.05em] text-muted tabular-nums">
            <span className="truncate group-hover:text-ink transition-colors">
              <span className="mr-1.5 text-accent">{idxLabel}</span>
              {note.film_title}
            </span>
            <span className="shrink-0">
              {note.start_ms != null ? msToMmss(note.start_ms) : deptLabel}
            </span>
          </div>
        </Link>
      </article>
    );
  }

  return (
    <article className="editorial-entry border-t border-hairline pt-6">
      <Link href={href} className="group block">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-accent tabular-nums">{idxLabel}</span>
            <span className="font-mono text-xs uppercase tracking-[0.06em] text-ink">
              {deptLabel} · {budgetLabel}
            </span>
          </div>
          {(note.start_ms != null || note.media_count) && (
            <span className="font-mono text-xs text-muted tabular-nums">
              {[
                note.start_ms != null ? msToMmss(note.start_ms) : null,
                note.media_count
                  ? `${note.media_count} ${note.media_count === 1 ? "FRAME" : "FRAMES"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>

        <EditorialImage
          src={note.cover_url}
          isPoster={note.cover_is_poster}
          alt={`${note.film_title} — ${note.title}`}
          department={note.department}
          filmTitle={filmLine}
          className="mb-4"
          style={{ viewTransitionName: frameVt }}
        />

        <h3
          style={{ viewTransitionName: titleVt }}
          className="editorial-title-link mb-2 font-display text-[clamp(1.45rem,2.2vw,1.9rem)] font-medium leading-[1.16] tracking-[-0.02em] text-ink text-balance w-fit"
        >
          {note.title}
        </h3>

        <div className="mb-3 font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
          {filmLine}
        </div>

        <p className="max-w-[58ch] text-[0.9375rem] leading-[1.55] text-muted">
          {note.problem}
        </p>

        {note.quote && (
          <blockquote className="mt-4 border-l-2 border-hairline pl-3.5 text-sm italic text-ink">
            &ldquo;{note.quote}&rdquo;
          </blockquote>
        )}
      </Link>
    </article>
  );
}
