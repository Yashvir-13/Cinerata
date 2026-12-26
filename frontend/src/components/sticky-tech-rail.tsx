"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Trash2 } from "lucide-react";

import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { api } from "@/lib/api";
import {
  formatBudgetTier,
  formatContributorKind,
  formatCreditRole,
  formatDepartment,
  isSafeHttpUrl,
  msToMmss,
} from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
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
  readingTime?: string;
  updatedLabel?: string;
}

export function StickyTechRail({
  note,
  chapters,
  readingTime,
  updatedLabel,
}: StickyTechRailProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isCurator = user?.role === "curator" || user?.role === "admin";

  const [activeId, setActiveId] = React.useState<string>(chapters[0]?.id ?? "");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const invalidateAfterChange = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.departments });
    void queryClient.invalidateQueries({ queryKey: queryKeys.noteDetail(note.slug) });
    void queryClient.invalidateQueries({ queryKey: ["notes-infinite"] });
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reviewQueue() });
    if (note.film_id) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.film(note.film_id) });
    }
  };

  const unpublishMutation = useMutation({
    mutationFn: () => api.unpublishNote(note.id, user!.accessToken),
    onSuccess: () => {
      invalidateAfterChange();
      router.push(`/drafts/${encodeURIComponent(note.id)}`);
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not unpublish note.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteNote(note.id, user!.accessToken),
    onSuccess: () => {
      setDeleteOpen(false);
      invalidateAfterChange();
      router.push("/");
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not delete note.");
    },
  });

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
      aria-label="Details"
      className="lg:sticky lg:top-24"
    >
      <div className="border-t border-hairline pt-4 pb-3 font-mono text-[11px] uppercase tracking-[0.09em] text-muted">
        Production Details
      </div>

      {note.poster_url && (
        <div className="mt-3 mb-5">
          <Link href={note.film_id ? `/films/${encodeURIComponent(note.film_id)}` : "#"} className="block w-fit">
            {/* Uncropped 2:3 TMDB poster thumbnail without box borders */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={note.poster_url}
              alt={`${note.film_title} poster`}
              loading="lazy"
              className="block aspect-[2/3] w-28 object-cover"
            />
          </Link>
        </div>
      )}

      <dl className="divide-y divide-hairline text-sm">
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-mono text-xs uppercase text-muted">Film</dt>
          <dd className="text-right font-medium text-ink">
            {note.film_id ? (
              <Link
                href={`/films/${encodeURIComponent(note.film_id)}`}
                className="underline decoration-hairline underline-offset-4 hover:decoration-accent"
              >
                {note.film_title}
              </Link>
            ) : (
              note.film_title
            )}
          </dd>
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
        {note.source_name && (
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-mono text-xs uppercase text-muted">Publication</dt>
            <dd className="text-right text-ink">{note.source_name}</dd>
          </div>
        )}
        {readingTime && (
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-mono text-xs uppercase text-muted">Reading Time</dt>
            <dd className="font-mono text-xs uppercase text-ink tabular-nums">{readingTime}</dd>
          </div>
        )}
        {updatedLabel && (
          <div className="flex justify-between gap-4 py-3">
            <dt className="font-mono text-xs uppercase text-muted">Updated</dt>
            <dd className="font-mono text-xs uppercase text-ink tabular-nums">{updatedLabel}</dd>
          </div>
        )}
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
              <span
                title="Contributor confirmed by Cinerata"
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-muted"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Confirmed
              </span>
            )}
          </dd>
        </div>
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
                  {chapter.startMs != null && chapter.startMs > 0 && (
                    <span>{msToMmss(chapter.startMs)}</span>
                  )}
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
                  href={
                    credit.person_id
                      ? `/people/${encodeURIComponent(credit.person_id)}`
                      : `/?q=${encodeURIComponent(credit.name)}`
                  }
                  className="text-right text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
                >
                  {credit.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Quiet verification line replacing loud green quote pills */}
      <p className="mt-6 border-t border-hairline pt-5 text-xs leading-relaxed text-muted">
        Every quote and timestamp on this page is checked against the original source before publishing.
      </p>

      {/* Tags */}
      {note.tags.length > 0 && (
        <div className="mt-6 border-t border-hairline pt-5">
          <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            Tags
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {note.tags.map((tag) => (
              <Link
                key={tag}
                href={`/?tag=${encodeURIComponent(tag)}`}
                className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:text-ink"
              >
                #{tag}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Primary source link CTA */}
      {(isSafeHttpUrl(note.source_url) || isSafeHttpUrl(note.source_embed_url)) && (
        <div className="mt-6 border-t border-hairline pt-5">
          <a
            href={(isSafeHttpUrl(note.source_url) ? note.source_url : note.source_embed_url) ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-[var(--note-accent,var(--accent))] underline-offset-4 transition-opacity hover:opacity-75"
          >
            Open original source ↗
          </a>
        </div>
      )}

      {/* Curator moderation controls */}
      {isCurator && (
        <div className="mt-6 space-y-2.5 border-t border-hairline pt-5">
          <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            Curator Controls
          </div>
          {actionError && (
            <p role="alert" className="text-xs text-danger-ink">
              {actionError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" className="flex-1">
              <Link href={`/drafts/${encodeURIComponent(note.id)}`}>
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1"
              disabled={unpublishMutation.isPending}
              onClick={() => unpublishMutation.mutate()}
            >
              {unpublishMutation.isPending ? "Moving..." : "Unpublish"}
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full border-danger text-danger-ink hover:bg-danger-bg hover:text-danger-ink"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete note
          </Button>
        </div>
      )}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this Scene Note?</DialogTitle>
            <DialogDescription>
              This permanently removes &ldquo;{note.title}&rdquo; from Cinerata.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? "Deleting..." : "Confirm delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
