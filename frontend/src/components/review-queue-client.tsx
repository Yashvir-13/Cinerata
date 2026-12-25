"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { api } from "@/lib/api";
import { formatDepartment } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";

export function ReviewQueueClient() {
  const { user, loading: authLoading } = useAuth();
  const isCurator = user?.role === "curator" || user?.role === "admin";

  const queueQuery = useQuery({
    queryKey: queryKeys.reviewQueue("pending"),
    queryFn: ({ signal }) => api.listReviewQueue(user!.accessToken, signal),
    enabled: Boolean(user?.accessToken && isCurator),
    staleTime: 10_000,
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

      {queueQuery.isPending ? (
        <div className="space-y-3">
          <div className="editorial-skeleton h-16 w-full" />
          <div className="editorial-skeleton h-16 w-full" />
        </div>
      ) : queueQuery.error ? (
        <div className="border border-hairline bg-mat p-6">
          <p className="text-sm text-muted">Could not load the review queue right now.</p>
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
                  <span className="text-muted">{formatDepartment(item.department)}</span>
                  <span className="text-muted">
                    {item.verified_quote_count}/{item.quote_count} quotes verified
                  </span>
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
    </div>
  );
}
