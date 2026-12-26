"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bookmark,
  BookOpenCheck,
  Check,
  Flag,
  Pencil,
  Trash2,
} from "lucide-react";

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
  mmssToMs,
  msToMmss,
} from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import { GUIDE_TOPICS } from "@/data/guide-topics";
import type { CorrectionIssueType, NoteDetail } from "@/lib/types";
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
  const matchingGuide = GUIDE_TOPICS.find((t) => t.department === note.department);

  const [activeId, setActiveId] = React.useState<string>(chapters[0]?.id ?? "");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [correctionOpen, setCorrectionOpen] = React.useState(false);
  const [showAllCredits, setShowAllCredits] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [engagementError, setEngagementError] = React.useState<string | null>(null);

  // Correction form state
  const [issueType, setIssueType] = React.useState<CorrectionIssueType>("quote");
  const [quoteText, setQuoteText] = React.useState("");
  const [timestampText, setTimestampText] = React.useState("");
  const [details, setDetails] = React.useState("");
  const [proofUrl, setProofUrl] = React.useState("");
  const [correctionDone, setCorrectionDone] = React.useState(false);
  const [correctionError, setCorrectionError] = React.useState<string | null>(null);

  const engagementQuery = useQuery({
    queryKey: ["note-engagement", note.id],
    queryFn: () => api.getNoteEngagement(note.id, user!.accessToken),
    enabled: Boolean(user?.accessToken),
    staleTime: 30_000,
  });

  const saved = Boolean(engagementQuery.data?.saved);
  const studied = Boolean(engagementQuery.data?.studied);

  const saveMutation = useMutation({
    mutationFn: (next: boolean) => api.setNoteSaved(note.id, next, user!.accessToken),
    onSuccess: (res) => {
      setEngagementError(null);
      queryClient.setQueryData(["note-engagement", note.id], (prev: { saved?: boolean; studied?: boolean } | undefined) => ({
        saved: res.saved,
        studied: Boolean(prev?.studied),
      }));
      void queryClient.invalidateQueries({ queryKey: ["account-summary"] });
    },
    onError: (err) => {
      setEngagementError(err instanceof Error ? err.message : "Could not update bookmark.");
    },
  });

  const studiedMutation = useMutation({
    mutationFn: (next: boolean) => api.setNoteStudied(note.id, next, user!.accessToken),
    onSuccess: (res) => {
      setEngagementError(null);
      queryClient.setQueryData(["note-engagement", note.id], (prev: { saved?: boolean; studied?: boolean } | undefined) => ({
        saved: Boolean(prev?.saved),
        studied: res.studied,
      }));
      void queryClient.invalidateQueries({ queryKey: ["account-summary"] });
    },
    onError: (err) => {
      setEngagementError(err instanceof Error ? err.message : "Could not update study mark.");
    },
  });

  const correctionMutation = useMutation({
    mutationFn: () => {
      const parsedMs = timestampText.trim() ? mmssToMs(timestampText) : null;
      return api.submitCorrection(
        note.id,
        {
          issue_type: issueType,
          quote_text: quoteText.trim() || null,
          timestamp_ms: parsedMs,
          details: details.trim(),
          source_url: proofUrl.trim() || null,
        },
        user?.accessToken ?? null
      );
    },
    onSuccess: () => {
      setCorrectionError(null);
      setCorrectionDone(true);
      setQuoteText("");
      setTimestampText("");
      setDetails("");
      setProofUrl("");
    },
    onError: (err) => {
      setCorrectionError(
        err instanceof Error ? err.message : "Could not send correction right now."
      );
    },
  });

  const invalidateAfterChange = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.departments });
    void queryClient.invalidateQueries({ queryKey: queryKeys.noteDetail(note.slug) });
    void queryClient.invalidateQueries({ queryKey: ["notes-infinite"] });
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
    void queryClient.invalidateQueries({ queryKey: ["search"] });
    void queryClient.invalidateQueries({ queryKey: ["films-directory"] });
    void queryClient.invalidateQueries({ queryKey: ["people-directory"] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myDrafts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reviewQueue() });
    if (note.film_id) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.film(note.film_id) });
    }
    for (const credit of note.credits) {
      if (credit.person_id) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.person(credit.person_id) });
      }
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

  const handleToggleSave = () => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(`/notes/${note.slug}`)}`);
      return;
    }
    saveMutation.mutate(!saved);
  };

  const handleToggleStudied = () => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(`/notes/${note.slug}`)}`);
      return;
    }
    studiedMutation.mutate(!studied);
  };

  const sourceHref = isSafeHttpUrl(note.source_url)
    ? note.source_url
    : isSafeHttpUrl(note.source_embed_url)
      ? note.source_embed_url
      : null;

  return (
    <aside aria-label="Details" className="lg:sticky lg:top-24">
      <div className="border-t border-hairline pt-4 pb-3 font-mono text-[11px] uppercase tracking-[0.09em] text-muted">
        Production Details
      </div>

      {/* Quiet reader actions: Save + private Mark as studied */}
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleToggleSave}
          disabled={saveMutation.isPending}
          aria-pressed={saved}
          className={cn(
            "inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.07em] transition-colors cursor-pointer",
            saved
              ? "border-ink bg-ink text-bg"
              : "border-hairline bg-transparent text-ink hover:border-ink"
          )}
        >
          <Bookmark className={cn("h-3.5 w-3.5", saved && "fill-current")} aria-hidden="true" />
          <span>{saved ? "Saved" : "Save"}</span>
        </button>
        <button
          type="button"
          onClick={handleToggleStudied}
          disabled={studiedMutation.isPending}
          aria-pressed={studied}
          className={cn(
            "inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.07em] transition-colors cursor-pointer",
            studied
              ? "border-verified bg-verified-bg text-verified-ink"
              : "border-hairline bg-transparent text-muted hover:border-ink hover:text-ink"
          )}
        >
          <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{studied ? "Studied" : "Mark studied"}</span>
        </button>
      </div>
      {engagementError && (
        <p role="alert" className="mb-4 text-xs text-danger-ink">
          {engagementError}
        </p>
      )}

      {note.poster_url && (
        <div className="mt-2 mb-5">
          {note.film_id ? (
            <Link href={`/films/${encodeURIComponent(note.film_id)}`} className="block w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={note.poster_url}
                alt={`${note.film_title} poster`}
                loading="lazy"
                className="block aspect-[2/3] w-28 object-cover"
              />
            </Link>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={note.poster_url}
              alt={`${note.film_title} poster`}
              loading="lazy"
              className="block aspect-[2/3] w-28 object-cover"
            />
          )}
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
          <dd className="text-right font-mono text-xs uppercase text-ink">
            <Link
              href={`/?department=${encodeURIComponent(note.department)}`}
              className="underline decoration-hairline underline-offset-4 hover:decoration-accent"
            >
              {formatDepartment(note.department)}
            </Link>
            {matchingGuide && (
              <Link
                href={`/guide/${matchingGuide.slug}`}
                className="ml-2 text-[10px] text-muted hover:text-ink"
              >
                (Guide)
              </Link>
            )}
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

      {/* Crew & cast credits (collapsed past 8 rows so short notes stay balanced) */}
      {note.credits.length > 0 && (
        <div className="mt-6 border-t border-hairline pt-5">
          <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Credits
          </div>
          <ul className="space-y-2.5 text-sm">
            {(showAllCredits ? note.credits : note.credits.slice(0, 8)).map((credit, idx) => (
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
          {note.credits.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllCredits((prev) => !prev)}
              className="mt-3 font-mono text-[11px] uppercase tracking-[0.07em] text-muted underline decoration-hairline underline-offset-4 hover:text-ink hover:decoration-accent cursor-pointer"
            >
              {showAllCredits
                ? "Show fewer credits"
                : `Show all ${note.credits.length} credits`}
            </button>
          )}
        </div>
      )}

      {/* Honest provenance/verification summary matching actual note state */}
      <p className="mt-6 border-t border-hairline pt-5 text-xs leading-relaxed text-muted">
        {note.quotes.length > 0 && note.quotes.every((q) => q.verified)
          ? "Quotes and timestamps on this page matched the original source transcript."
          : note.quotes.length > 0
            ? `${note.quotes.filter((q) => q.verified).length} of ${note.quotes.length} quotes matched the source transcript automatically. Unchecked lines should be confirmed in the original source.`
            : note.draft_mode === "video_url"
              ? "Summary note drafted from the linked video without captions. No auto-generated quotes were added."
              : "No verbatim quotes attached yet. Check the linked original source for direct wording."}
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

      {/* Primary source link + Suggest a correction */}
      <div className="mt-6 space-y-3 border-t border-hairline pt-5">
        {sourceHref && (
          <a
            href={sourceHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              void api.recordNoteEvent(note.id, "source_click").catch(() => undefined);
            }}
            className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-[var(--note-accent,var(--accent))] underline-offset-4 transition-opacity hover:opacity-75"
          >
            Open original source ↗
          </a>
        )}
        <div>
          <button
            type="button"
            onClick={() => {
              setCorrectionDone(false);
              setCorrectionError(null);
              setCorrectionOpen(true);
            }}
            className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-muted transition-colors hover:text-ink cursor-pointer"
          >
            <Flag className="h-3 w-3" aria-hidden="true" />
            <span>Suggest a correction</span>
          </button>
        </div>
      </div>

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

      {/* Suggest a correction modal */}
      <Dialog open={correctionOpen} onOpenChange={setCorrectionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suggest a correction</DialogTitle>
            <DialogDescription>
              Flag a wrong quote, timestamp, credit, or broken link on &ldquo;{note.title}&rdquo;.
            </DialogDescription>
          </DialogHeader>

          {correctionDone ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-2 border border-verified bg-verified-bg px-3.5 py-3 text-sm text-verified-ink">
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Sent to the review queue. Thanks for helping keep notes accurate.</span>
              </div>
              <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={() => setCorrectionOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="mt-4 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (details.trim().length < 5) {
                  setCorrectionError("Describe what needs fixing in at least a few words.");
                  return;
                }
                correctionMutation.mutate();
              }}
            >
              {correctionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 border border-danger bg-danger-bg px-3 py-2 text-xs text-danger-ink"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{correctionError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="corr-type"
                    className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-muted"
                  >
                    What&apos;s wrong?
                  </label>
                  <select
                    id="corr-type"
                    value={issueType}
                    onChange={(event) =>
                      setIssueType(event.target.value as CorrectionIssueType)
                    }
                    className="min-h-10 w-full border border-hairline bg-bg px-2.5 py-1.5 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none"
                  >
                    <option value="quote">Quote wording</option>
                    <option value="timestamp">Timestamp</option>
                    <option value="credit">Credit / Role</option>
                    <option value="factual">Factual detail</option>
                    <option value="link">Broken link</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="corr-time"
                    className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-muted"
                  >
                    Timestamp (optional)
                  </label>
                  <input
                    id="corr-time"
                    type="text"
                    value={timestampText}
                    onChange={(event) => setTimestampText(event.target.value)}
                    placeholder="e.g. 02:18"
                    className="min-h-10 w-full border border-hairline bg-bg px-3 py-1.5 font-mono text-xs text-ink tabular-nums focus:border-ink focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="corr-details"
                  className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-muted"
                >
                  Correction details
                </label>
                <textarea
                  id="corr-details"
                  required
                  rows={3}
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  placeholder="Share the exact wording, right timestamp, or missing credit..."
                  className="w-full border border-hairline bg-bg p-3 text-sm text-ink focus:border-ink focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="corr-quote"
                  className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-muted"
                >
                  Quoted line (optional)
                </label>
                <input
                  id="corr-quote"
                  type="text"
                  value={quoteText}
                  onChange={(event) => setQuoteText(event.target.value)}
                  placeholder="Line in question"
                  className="min-h-10 w-full border border-hairline bg-bg px-3 py-1.5 text-sm text-ink focus:border-ink focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="corr-url"
                  className="mb-1 block font-mono text-[11px] uppercase tracking-[0.06em] text-muted"
                >
                  Source link (optional)
                </label>
                <input
                  id="corr-url"
                  type="url"
                  value={proofUrl}
                  onChange={(event) => setProofUrl(event.target.value)}
                  placeholder="https://..."
                  className="min-h-10 w-full border border-hairline bg-bg px-3 py-1.5 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCorrectionOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="accent"
                  disabled={correctionMutation.isPending}
                >
                  {correctionMutation.isPending ? "Sending..." : "Send correction"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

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
