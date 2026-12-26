"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Check, ExternalLink, Trash2 } from "lucide-react";

import { useAuth } from "./auth-provider";
import { DraftReviewPanel } from "./draft-review-panel";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { api } from "@/lib/api";
import { isSafeHttpUrl, parseVideoEmbed } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { DraftNotePayload, NoteDetail } from "@/lib/types";

export function DraftDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();

  const [draft, setDraft] = React.useState<DraftNotePayload | null>(null);
  const [mismatchedQuotes, setMismatchedQuotes] = React.useState<string[]>([]);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [publishedNote, setPublishedNote] = React.useState<NoteDetail | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  // Prevent background polls or metadata refetches from wiping unsaved editor changes.
  const isDirtyRef = React.useRef(false);
  const hydratedVersionRef = React.useRef<string>("");
  const pollStartRef = React.useRef<number | null>(null);

  const draftQuery = useQuery({
    queryKey: queryKeys.draft(id),
    queryFn: ({ signal }) => api.getNoteDraft(id, user!.accessToken, signal),
    enabled: Boolean(user?.accessToken),
    staleTime: 0,
    refetchInterval: (query) => {
      const intake = query.state.data?.intake_status;
      if (intake === "queued" || intake === "running") {
        if (pollStartRef.current === null) pollStartRef.current = Date.now();
        return Date.now() - pollStartRef.current > 30_000 ? 4000 : 2000;
      }
      pollStartRef.current = null;
      return false;
    },
  });

  React.useEffect(() => {
    const data = draftQuery.data;
    if (!data) return;
    const versionKey = `${data.intake_status ?? "ready"}|${data.intake_finished_at ?? ""}|${data.title}|${data.quotes.length}`;
    if (isDirtyRef.current && hydratedVersionRef.current !== "") {
      return;
    }
    if (hydratedVersionRef.current === versionKey && draft !== null) {
      return;
    }
    hydratedVersionRef.current = versionKey;
    setDraft({
      title: data.title,
      department: data.department,
      problem: data.problem,
      failed_attempt: data.failed_attempt ?? "",
      fix: data.fix,
      lesson: data.lesson ?? "",
      source_name: data.source_name ?? null,
      diagram_key: data.diagram_key ?? null,
      tags: data.tags,
      quotes: data.quotes,
    });
    setMismatchedQuotes(data.mismatched_quotes ?? []);
  }, [draftQuery.data, draft]);

  const handleDraftChange = React.useCallback((next: DraftNotePayload) => {
    isDirtyRef.current = true;
    setDraft(next);
  }, []);

  const invalidateLists = (extraSlug?: string) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.draft(id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myDrafts });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reviewQueue() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.departments });
    void queryClient.invalidateQueries({ queryKey: ["notes-infinite"] });
    void queryClient.invalidateQueries({ queryKey: ["notes"] });
    void queryClient.invalidateQueries({ queryKey: ["search"] });
    void queryClient.invalidateQueries({ queryKey: ["films-directory"] });
    void queryClient.invalidateQueries({ queryKey: ["people-directory"] });
    if (draftQuery.data?.film_id) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.film(draftQuery.data.film_id) });
    }
    if (draftQuery.data?.slug) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.noteDetail(draftQuery.data.slug),
      });
    }
    if (extraSlug && extraSlug !== draftQuery.data?.slug) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.noteDetail(extraSlug),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: (payload: DraftNotePayload) =>
      api.updateNote(id, payload, user!.accessToken),
    onSuccess: (res) => {
      isDirtyRef.current = false;
      hydratedVersionRef.current = "";
      setMismatchedQuotes(res.mismatched_quotes ?? []);
      setActionError(null);
      setStatusMessage("Changes saved.");
      invalidateLists(res.slug);
      void draftQuery.refetch();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not save changes.");
    },
  });

  const submitReviewMutation = useMutation({
    mutationFn: () => api.submitForReview(id, user!.accessToken),
    onSuccess: () => {
      setActionError(null);
      setStatusMessage("Sent to the curator review queue.");
      invalidateLists();
      void draftQuery.refetch();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not submit draft for review."
      );
    },
  });

  const verifyContributorMutation = useMutation({
    mutationFn: () => api.verifyContributor(id, user!.accessToken),
    onSuccess: () => {
      setActionError(null);
      setStatusMessage("Contributor marked as verified.");
      void draftQuery.refetch();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not verify contributor."
      );
    },
  });

  const approveMutation = useMutation({
    mutationFn: (payload: DraftNotePayload) =>
      api.approveNote(id, payload, user!.accessToken),
    onSuccess: (published) => {
      isDirtyRef.current = false;
      setActionError(null);
      setPublishedNote(published);
      setStatusMessage("Scene note approved and published.");
      invalidateLists(published.slug);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not publish this note."
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteNote(id, user!.accessToken),
    onSuccess: () => {
      setDeleteOpen(false);
      invalidateLists();
      router.push(isCurator ? "/review" : "/drafts");
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not delete this note.");
    },
  });

  const retryDraftMutation = useMutation({
    mutationFn: () => api.retryDraft(id, user!.accessToken),
    onSuccess: () => {
      isDirtyRef.current = false;
      hydratedVersionRef.current = "";
      pollStartRef.current = Date.now();
      setActionError(null);
      setStatusMessage("Queued a fresh draft run.");
      invalidateLists();
      void draftQuery.refetch();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not retry drafting right now."
      );
    },
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[1120px] px-5 py-16 sm:px-8">
        <div className="editorial-skeleton mb-6 h-10 w-60" />
        <div className="editorial-skeleton h-96 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[460px] px-5 py-16 sm:py-24">
        <section className="border border-hairline bg-mat p-7">
          <h1 className="mb-3 font-display text-3xl font-medium text-ink">
            Sign in to view this draft
          </h1>
          <Button asChild variant="accent">
            <Link href={`/login?next=/drafts/${encodeURIComponent(id)}`}>Sign in</Link>
          </Button>
        </section>
      </div>
    );
  }

  if (draftQuery.isPending || (!draft && !draftQuery.error)) {
    return (
      <div className="mx-auto max-w-[1120px] px-5 py-16 sm:px-8">
        <div className="editorial-skeleton mb-6 h-10 w-72" />
        <div className="editorial-skeleton h-96 w-full" />
      </div>
    );
  }

  if (draftQuery.error || !draftQuery.data || !draft) {
    return (
      <div className="mx-auto max-w-[1120px] px-5 py-24 text-center sm:px-8">
        <h1 className="mb-3 font-display text-3xl font-medium text-ink">
          Could not open this draft.
        </h1>
        <p className="mx-auto mb-8 max-w-[46ch] text-sm text-muted">
          {draftQuery.error instanceof Error
            ? draftQuery.error.message
            : "It may have been deleted or belong to another account."}
        </p>
        <Button asChild variant="outline">
          <Link href="/drafts">Back to My Drafts</Link>
        </Button>
      </div>
    );
  }

  const record = draftQuery.data;
  const isCurator =
    Boolean(record.can_publish) || user.role === "curator" || user.role === "admin";
  const canDelete = isCurator || record.status !== "published";
  const isIntakeActive =
    record.intake_status === "queued" || record.intake_status === "running";
  const stageLabel =
    record.intake_stage === "ingesting"
      ? "Reading source..."
      : record.intake_stage === "drafting"
        ? "Drafting note..."
        : record.intake_stage === "verifying"
          ? "Checking quotes..."
          : "Queued for drafting...";
  const isYouTubeSource =
    record.source_type === "url" &&
    parseVideoEmbed(record.source_url)?.provider === "youtube";
  const canRetryDraft =
    !isIntakeActive &&
    record.status === "draft" &&
    (record.raw_transcript.trim().length > 0 || isYouTubeSource);

  const validateRequired = (payload: DraftNotePayload): boolean => {
    if (
      !payload.title.trim() ||
      !payload.problem.trim() ||
      !payload.fix.trim()
    ) {
      setActionError(
        "Title, Problem, and How We Fixed It must be filled in."
      );
      return false;
    }
    return true;
  };

  return (
    <div className="mx-auto max-w-[1180px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="mb-8 border-b border-hairline pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={isCurator ? "/review" : "/drafts"}
            className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isCurator ? "Review Queue" : "My Drafts"}</span>
          </Link>

          <span className="bg-mat px-2 py-1 font-mono text-xs uppercase tracking-[0.06em] text-ink">
            {record.status.replace("_", " ")}
          </span>
        </div>

        <h1 className="font-display text-[clamp(1.85rem,3.5vw,2.75rem)] font-medium leading-[1.1] tracking-[-0.025em] text-ink">
          {record.film_title || "Draft Scene Note"}
          {record.film_year ? (
            <span className="ml-2 font-mono text-base font-normal text-muted tabular-nums">
              ({record.film_year})
            </span>
          ) : null}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-muted">
          <span>
            Submitted by{" "}
            <strong className="font-medium text-ink">
              {record.submitted_by_name || record.submitted_by_kind}
            </strong>
          </span>
          {record.contributor_verified && (
            <span className="inline-flex items-center gap-1 bg-verified-bg px-2 py-0.5 font-mono text-[11px] uppercase text-verified-ink">
              <Check className="h-3 w-3" aria-hidden="true" />
              Verified
            </span>
          )}
          {isSafeHttpUrl(record.source_url) && (
            <a
              href={record.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
            >
              <span>Original source</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      {record.intake_error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{record.intake_error}</span>
        </div>
      )}

      {record.draft_mode === "video_url" && !record.intake_error && !isIntakeActive && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 border border-check bg-check-bg px-4 py-3 text-sm text-check-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Captions weren&apos;t available{record.caption_fallback_reason ? ` (${record.caption_fallback_reason})` : ""}, so this draft summarizes the video without auto-generated quotes. Add verified quotes and timestamps from the player before publishing.
          </span>
        </div>
      )}

      {statusMessage && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 border border-verified bg-verified-bg px-4 py-3 text-sm text-verified-ink"
        >
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <DraftReviewPanel
            draft={draft}
            onChange={handleDraftChange}
            onApprove={() => {
              if (!validateRequired(draft)) return;
              approveMutation.mutate(draft);
            }}
            canPublish={isCurator}
            onSave={() => {
              if (!validateRequired(draft)) return;
              saveMutation.mutate(draft);
            }}
            isSaving={saveMutation.isPending}
            onSubmitForReview={
              !isCurator && record.status === "draft" && !isIntakeActive
                ? () => submitReviewMutation.mutate()
                : undefined
            }
            isSubmittingReview={submitReviewMutation.isPending}
            isSubmitting={isIntakeActive}
            submitStage={isIntakeActive ? stageLabel : null}
            isPublishing={approveMutation.isPending}
            error={null}
            publishedNote={publishedNote}
            mismatchedQuotes={mismatchedQuotes}
          />
        </div>

        <aside className="min-w-0 space-y-6 lg:col-span-4 lg:sticky lg:top-24">
          {record.raw_transcript && (
            <section className="border border-hairline bg-mat p-5">
              <h2 className="mb-3 border-b border-hairline pb-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                Source Transcript
              </h2>
              <p className="max-h-80 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-ink">
                {record.raw_transcript}
              </p>
            </section>
          )}

          <section className="space-y-3 border border-hairline bg-mat p-5">
            <h2 className="border-b border-hairline pb-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              Actions
            </h2>

            {canRetryDraft && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={retryDraftMutation.isPending}
                onClick={() => retryDraftMutation.mutate()}
              >
                {retryDraftMutation.isPending ? "Retrying draft..." : "Retry draft"}
              </Button>
            )}

            {isCurator && !record.contributor_verified && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={verifyContributorMutation.isPending}
                onClick={() => verifyContributorMutation.mutate()}
              >
                {verifyContributorMutation.isPending
                  ? "Verifying..."
                  : "Verify contributor"}
              </Button>
            )}

            {canDelete && (
              <Button
                type="button"
                variant="outline"
                className="w-full border-danger text-danger-ink hover:bg-danger-bg hover:text-danger-ink"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete {record.status === "published" ? "note" : "draft"}
              </Button>
            )}
          </section>
        </aside>
      </div>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete this {record.status === "published" ? "note" : "draft"}?
            </DialogTitle>
            <DialogDescription>
              This permanently removes &ldquo;{draft.title}&rdquo;. This cannot be undone.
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
    </div>
  );
}
