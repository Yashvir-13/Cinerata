"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";

import {
  formatBudgetTier,
  formatContributorKind,
  formatCreditRole,
  formatDepartment,
  isSafeHttpUrl,
  msToMmss,
} from "@/lib/format";
import type { NoteDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ChapterItem {
  id: string;
  label: string;
  startMs?: number | null;
}

interface StickyTechRailProps {
  note: NoteDetail;
  chapters: ChapterItem[];
}

export function StickyTechRail({ note, chapters }: StickyTechRailProps) {
  const [activeId, setActiveId] = React.useState<string>(chapters[0]?.id ?? "");

  React.useEffect(() => {
    const elements = chapters
      .map((chapter) => document.getElementById(chapter.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-20% 0px -60% 0px", threshold: [0, 0.25] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [chapters]);

  return (
    <aside
      aria-label="Technical sheet"
      className="border border-hairline bg-mat p-5 sm:p-6 lg:sticky lg:top-24"
    >
      <div className="border-b border-hairline pb-3.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
        Technical Sheet
      </div>

      <dl className="divide-y divide-hairline text-sm">
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-mono text-xs uppercase text-muted">Film</dt>
          <dd className="text-right font-medium text-ink">{note.film_title}</dd>
        </div>
        {note.film_year && (
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-mono text-xs uppercase text-muted">Year</dt>
            <dd className="font-mono text-xs text-ink tabular-nums">{note.film_year}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-mono text-xs uppercase text-muted">Department</dt>
          <dd className="font-mono text-xs uppercase text-ink">
            <Link
              href={`/?department=${encodeURIComponent(note.department)}`}
              className="underline decoration-hairline underline-offset-4 hover:decoration-accent"
            >
              {formatDepartment(note.department)}
            </Link>
          </dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-mono text-xs uppercase text-muted">Budget</dt>
          <dd className="font-mono text-xs uppercase text-ink">
            <Link
              href={`/?budget_tier=${encodeURIComponent(note.budget_tier)}`}
              className="underline decoration-hairline underline-offset-4 hover:decoration-accent"
            >
              {formatBudgetTier(note.budget_tier)}
            </Link>
          </dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-mono text-xs uppercase text-muted">Contributor</dt>
          <dd className="flex flex-col items-end gap-1 text-right">
            <span className="font-mono text-xs uppercase text-ink">
              {formatContributorKind(note.submitted_by_kind)}
            </span>
            {note.submitted_by_name && (
              <span className="text-xs text-muted">{note.submitted_by_name}</span>
            )}
            {note.contributor_verified && (
              <span className="inline-flex items-center gap-1 bg-verified-bg px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-[0.05em] text-verified-ink">
                <Check className="h-3 w-3" aria-hidden="true" />
                Verified
              </span>
            )}
          </dd>
        </div>
        {isSafeHttpUrl(note.source_url) && (
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-mono text-xs uppercase text-muted">Source</dt>
            <dd className="text-right">
              <a
                href={note.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
              >
                <span>Original link</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </dd>
          </div>
        )}
      </dl>

      {/* Scroll-tracked chapter index */}
      <div className="mt-2 border-t border-hairline pt-5">
        <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Sections
        </div>
        <ul className="space-y-2.5 font-mono text-xs tabular-nums">
          {chapters.map((chapter) => {
            const isActive = activeId === chapter.id;
            return (
              <li key={chapter.id}>
                <a
                  href={`#${chapter.id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={cn(
                    "flex items-baseline justify-between gap-3 transition-colors",
                    isActive
                      ? "text-ink underline decoration-accent underline-offset-4"
                      : "text-muted hover:text-ink"
                  )}
                >
                  <span>{chapter.label}</span>
                  {chapter.startMs != null && <span>{msToMmss(chapter.startMs)}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Crew & cast credits */}
      {note.credits.length > 0 && (
        <div className="mt-6 border-t border-hairline pt-5">
          <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Credits
          </div>
          <ul className="space-y-2.5 text-sm">
            {note.credits.map((credit, idx) => (
              <li
                key={`${credit.name}-${credit.role}-${idx}`}
                className="flex items-baseline justify-between gap-4"
              >
                <span className="text-muted">
                  {credit.job_title || formatCreditRole(credit.role)}
                </span>
                <Link
                  href={`/?q=${encodeURIComponent(credit.name)}`}
                  className="text-right text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
                >
                  {credit.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Tags */}
      {note.tags.length > 0 && (
        <div className="mt-6 border-t border-hairline pt-5">
          <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Tags
          </div>
          <div className="flex flex-wrap gap-2">
            {note.tags.map((tag) => (
              <Link
                key={tag}
                href={`/?tag=${encodeURIComponent(tag)}`}
                className="border border-hairline bg-bg px-2 py-1 font-mono text-[11px] uppercase tracking-[0.06em] text-ink transition-colors hover:border-ink"
              >
                {tag}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Primary source link CTA matching Stitch SceneNoteBreakdown rail */}
      {(isSafeHttpUrl(note.source_url) || isSafeHttpUrl(note.source_embed_url)) && (
        <div className="mt-6 border-t border-hairline pt-6">
          <a
            href={(isSafeHttpUrl(note.source_url) ? note.source_url : note.source_embed_url) ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full border border-ink px-4 py-3 text-center font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-ink hover:text-bg"
          >
            Open original source ↗
          </a>
        </div>
      )}
    </aside>
  );
}
