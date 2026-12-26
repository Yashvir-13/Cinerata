"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { api } from "@/lib/api";
import { formatDepartment, formatMonthYear, msToMmss } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { CuratorCorrectionItem } from "@/lib/types";

function CorrectionRow({
  item,
  onResolve,
  busy,
}: {
  item: CuratorCorrectionItem;
  onResolve: (id: string, status: "accepted" | "dismissed", note: string) => void;
  busy: boolean;
}) {
  const [curatorNote, setCuratorNote] = React.useState(item.curator_note ?? "");

  return (
    <li className="space-y-3 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.06em]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-check-bg px-1.5 py-0.5 text-check-ink">{item.issue_type}</span>
          {item.timestamp_ms != null && item.timestamp_ms > 0 && (
            <span className="text-muted tabular-nums">{msToMmss(item.timestamp_ms)}</span>
          )}
          <span className="text-muted">{formatMonthYear(item.created_at)}</span>
        </div>
        <Link
          href={`/drafts/${encodeURIComponent(item.scene_note_id)}`}
          className="text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
        >
          Edit note →
        </Link>
      </div>

      <div>
        <Link
          href={`/notes/${encodeURIComponent(item.note_slug)}`}
          className="font-display text-lg font-medium text-ink hover:text-accent"
        >
          {item.note_title}
        </Link>
        <span className="ml-2 text-xs text-muted">{item.film_title}</span>
      </div>

      {item.quote_text && (
        <blockquote className="border-l-2 border-hairline pl-3 text-sm italic text-muted">
          &ldquo;{item.quote_text}&rdquo;
        </blockquote>
      )}
      <p className="text-sm leading-relaxed text-ink">{item.details}</p>

      <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
        <input
          type="text"
          value={curatorNote}
          onChange={(event) => setCuratorNote(event.target.value)}
          placeholder="Public correction note (optional when accepting)"
          className="min-h-9 flex-1 border border-hairline bg-bg px-3 py-1 text-xs text-ink focus:border-ink focus:outline-none"
        />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="accent"
            size="sm"
            disabled={busy}
            onClick={() => onResolve(item.id, "accepted", curatorNote)}
          >
            Accept
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onResolve(item.id, "dismissed", curatorNote)}
          >
            Dismiss
          </Button>
        </div>
      </div>
    </li>
  );
}

export function ReviewQueueClient() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const isCurator = user?.role === "curator" || user?.role === "admin";

  const queueQuery = useQuery({
    queryKey: queryKeys.reviewQueue("pending"),
    queryFn: ({ signal }) => api.listReviewQueue(user!.accessToken, signal),
    enabled: Boolean(user?.accessToken && isCurator),
    staleTime: 10_000,
  });

  const correctionsQuery = useQuery({
    queryKey: ["curator-corrections", "open"],
    queryFn: ({ signal }) => api.listCuratorCorrections(user!.accessToken, "open", signal),
    enabled: Boolean(user?.accessToken && isCurator),
    staleTime: 10_000,
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string;
      status: "accepted" | "dismissed";
      note: string;
    }) =>
      api.resolveCorrection(id, { status, curator_note: note.trim() || null }, user!.accessToken),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["curator-corrections"] });
      void queryClient.invalidateQueries({ queryKey: ["note-corrections"] });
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

  if (!user || !isCurator) {
    return (
      <div className="mx-auto max-w-[460px] px-5 py-16 sm:py-24">
        <section className="border border-hairline bg-mat p-7">
          <h1 className="mb-3 font-display text-3xl font-medium text-ink">
            Curator access required
          </h1>
          <p className="mb-6 text-sm text-muted">
            Sign in with a curator account to review pending Scene Notes.
          </p>
          <Button asChild variant="outline">
            <Link href={user ? "/" : "/login?next=/review"}>
              {user ? "Back to Browse" : "Sign in"}
            </Link>
          </Button>
        </section>
      </div>
    );
  }

  const items = queueQuery.data ?? [];
  const corrections = correctionsQuery.data ?? [];

  return (
    <div className="mx-auto max-w-[1040px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="mb-8 border-b border-hairline pb-6">
        <h1 className="font-display text-[clamp(2rem,3.6vw,2.9rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink">
          Review Queue
        </h1>
        <p className="mt-2 text-sm text-muted">
          Oldest submissions first. Check quotes against the original source before publishing.
        </p>
      </header>

      <Tabs defaultValue="drafts">
        <TabsList className="mb-6 max-w-sm grid-cols-2">
          <TabsTrigger value="drafts">Drafts ({items.length})</TabsTrigger>
          <TabsTrigger value="corrections">Corrections ({corrections.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="drafts">
          {queueQuery.isPending ? (
            <div className="space-y-3">
              <div className="editorial-skeleton h-16 w-full" />
              <div className="editorial-skeleton h-16 w-full" />
            </div>
          ) : queueQuery.error ? (
            <div className="border border-hairline bg-mat p-6">
              <p className="mb-3 text-sm text-muted">Could not load the review queue right now.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void queueQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="border border-hairline bg-mat p-8 text-center">
              <h2 className="mb-2 font-display text-2xl font-medium text-ink">
                Queue is clear
              </h2>
              <p className="text-sm text-muted">
                Every submitted Scene Note has been reviewed.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline border-t border-b border-hairline">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em]">
                      <span className="bg-check-bg px-1.5 py-0.5 text-check-ink">
                        {item.status.replace("_", " ")}
                      </span>
                      {item.intake_status === "queued" || item.intake_status === "running" ? (
                        <span className="bg-mat px-1.5 py-0.5 text-ink">
                          {item.intake_stage || item.intake_status}
                        </span>
                      ) : item.intake_status === "failed" ? (
                        <span className="bg-danger-bg px-1.5 py-0.5 text-danger-ink">
                          intake failed
                        </span>
                      ) : null}
                      <span className="text-muted">{formatDepartment(item.department)}</span>
                      <span className="text-muted">
                        {item.verified_quote_count}/{item.quote_count} quotes checked
                      </span>
                      {item.created_at && (
                        <span className="text-muted">{formatMonthYear(item.created_at)}</span>
                      )}
                    </div>
                    <Link
                      href={`/drafts/${encodeURIComponent(item.id)}`}
                      className="font-display text-xl font-medium text-ink hover:text-accent"
                    >
                      {item.title}
                    </Link>
                    <p className="text-xs text-muted">
                      {item.film_title}
                      {item.film_year ? ` (${item.film_year})` : ""} · Submitted by{" "}
                      {item.submitted_by_name || item.submitted_by_kind}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="shrink-0">
                    <Link href={`/drafts/${encodeURIComponent(item.id)}`}>Review</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="corrections">
          {correctionsQuery.isPending ? (
            <div className="space-y-3">
              <div className="editorial-skeleton h-20 w-full" />
            </div>
          ) : correctionsQuery.error ? (
            <div className="border border-hairline bg-mat p-6">
              <p className="mb-3 text-sm text-muted">Could not load corrections right now.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void correctionsQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : corrections.length === 0 ? (
            <div className="border border-hairline bg-mat p-8 text-center">
              <h2 className="mb-2 font-display text-2xl font-medium text-ink">
                No open corrections
              </h2>
              <p className="text-sm text-muted">
                Reader-submitted quote, timestamp, and credit flags appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline border-t border-b border-hairline">
              {corrections.map((item) => (
                <CorrectionRow
                  key={item.id}
                  item={item}
                  busy={resolveMutation.isPending}
                  onResolve={(id, status, note) =>
                    resolveMutation.mutate({ id, status, note })
                  }
                />
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
