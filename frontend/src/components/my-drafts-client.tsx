"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Trash2 } from "lucide-react";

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
import { formatDepartment, formatMonthYear } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { NoteQueueItem, NoteStatus } from "@/lib/types";

function statusLabel(status: NoteStatus): string {
  if (status === "published") return "Published";
  if (status === "in_review") return "In Review";
  return "Draft";
}

function statusClass(status: NoteStatus): string {
  if (status === "published") return "bg-verified-bg text-verified-ink";
  if (status === "in_review") return "bg-check-bg text-check-ink";
  return "bg-mat text-muted";
}

export function MyDraftsClient() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = React.useState<NoteQueueItem | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const draftsQuery = useQuery({
    queryKey: queryKeys.myDrafts,
    queryFn: ({ signal }) => api.listMyNotes(user!.accessToken, signal),
    enabled: Boolean(user?.accessToken),
    staleTime: 10_000,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteNote(id, user!.accessToken),
    onSuccess: () => {
      setDeleteTarget(null);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myDrafts });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reviewQueue() });
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Could not delete this draft."
      );
    },
  });

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[1040px] px-5 py-16 sm:px-8">
        <div className="editorial-skeleton mb-6 h-10 w-60" />
        <div className="editorial-skeleton h-52 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[460px] px-5 py-16 sm:py-24">
        <section className="border border-hairline bg-mat p-7">
          <h1 className="mb-3 font-display text-3xl font-medium text-ink">
            Sign in to view your drafts
          </h1>
          <p className="mb-6 text-sm text-muted">
            Your submitted Scene Notes and drafts live here.
          </p>
          <Button asChild variant="accent">
            <Link href="/login?next=/drafts">Sign in</Link>
          </Button>
        </section>
      </div>
    );
  }

  const notes = draftsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-[1040px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <h1 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink">
            My Drafts
          </h1>
          <p className="mt-2 text-sm text-muted">
            Resume unfinished notes or check review status.
          </p>
        </div>
        <Button asChild variant="accent" size="sm">
          <Link href="/submit">New Scene Note</Link>
        </Button>
      </header>

      {actionError && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {draftsQuery.isPending ? (
        <div className="space-y-3">
          <div className="editorial-skeleton h-16 w-full" />
          <div className="editorial-skeleton h-16 w-full" />
        </div>
      ) : draftsQuery.error ? (
        <div className="border border-hairline bg-mat p-6">
          <p className="mb-3 text-sm text-muted">Could not load your drafts right now.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void draftsQuery.refetch()}>
            Try again
          </Button>
        </div>
      ) : notes.length === 0 ? (
        <div className="border border-hairline bg-mat p-8 text-center">
          <h2 className="mb-2 font-display text-2xl font-medium text-ink">
            No drafts yet
          </h2>
          <p className="mb-6 text-sm text-muted">
            Submit an interview link, voice note, or transcript to start your first Scene Note.
          </p>
          <Button asChild variant="accent">
            <Link href="/submit">Submit a Scene Note</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-hairline border-t border-b border-hairline">
          {notes.map((item) => (
            <li
              key={item.id}
              className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em]">
                  <span className={`px-1.5 py-0.5 ${statusClass(item.status)}`}>
                    {statusLabel(item.status)}
                  </span>
                  {item.intake_status === "queued" || item.intake_status === "running" ? (
                    <span className="bg-mat px-1.5 py-0.5 text-ink">
                      {item.intake_stage || item.intake_status}
                    </span>
                  ) : item.intake_status === "failed" ? (
                    <span className="bg-danger-bg px-1.5 py-0.5 text-danger-ink">
                      needs attention
                    </span>
                  ) : null}
                  <span className="text-muted">{formatDepartment(item.department)}</span>
                  <span className="text-muted">
                    {item.verified_quote_count}/{item.quote_count} quotes checked
                  </span>
                  {(item.published_at || item.created_at) && (
                    <span className="text-muted">
                      {formatMonthYear(item.published_at || item.created_at)}
                    </span>
                  )}
                </div>
                <Link
                  href={
                    item.status === "published"
                      ? `/notes/${encodeURIComponent(item.slug)}`
                      : `/drafts/${encodeURIComponent(item.id)}`
                  }
                  className="font-display text-xl font-medium text-ink hover:text-accent"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-muted">
                  {item.film_title}
                  {item.film_year ? ` (${item.film_year})` : ""}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={
                      item.status === "published"
                        ? `/notes/${encodeURIComponent(item.slug)}`
                        : `/drafts/${encodeURIComponent(item.id)}`
                    }
                  >
                    {item.status === "published" ? "View" : "Open draft"}
                  </Link>
                </Button>
                {item.status !== "published" && (
                  <button
                    type="button"
                    aria-label={`Delete draft ${item.title}`}
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex h-8 w-8 items-center justify-center border border-hairline text-muted hover:border-danger hover:text-danger-ink cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this draft?</DialogTitle>
            <DialogDescription>
              &ldquo;{deleteTarget?.title}&rdquo; will be removed permanently.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete draft"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
