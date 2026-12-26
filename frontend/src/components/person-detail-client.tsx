"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";

import { Button } from "./ui/button";
import { api, ApiError } from "@/lib/api";
import { formatCreditRole, formatDepartment } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { PersonDetail } from "@/lib/types";

export function PersonDetailClient({
  id,
  initialPerson,
}: {
  id: string;
  initialPerson?: PersonDetail | null;
}) {
  const [avatarBroken, setAvatarBroken] = React.useState(false);
  const personQuery = useQuery({
    queryKey: queryKeys.person(id),
    queryFn: ({ signal }) => api.getPerson(id, signal),
    initialData: initialPerson ?? undefined,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  });

  if (personQuery.isPending) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8 lg:px-12">
        <div className="editorial-skeleton mb-6 h-12 w-72" />
        <div className="editorial-skeleton h-72 w-full" />
      </div>
    );
  }

  const isNotFound = personQuery.error instanceof ApiError && personQuery.error.status === 404;
  if (isNotFound || (!personQuery.error && !personQuery.data)) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          404 / Not Found
        </p>
        <h1 className="mb-4 font-display text-4xl font-medium text-ink">
          Person not found.
        </h1>
        <Button asChild variant="outline">
          <Link href="/people">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Crew
          </Link>
        </Button>
      </div>
    );
  }

  if (personQuery.error || !personQuery.data) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
        <h1 className="mb-4 font-display text-3xl font-medium text-ink">
          Could not load this person right now.
        </h1>
        <div className="flex flex-wrap justify-center gap-3">
          <Button type="button" variant="accent" onClick={() => void personQuery.refetch()}>
            Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/people">Back to Crew</Link>
          </Button>
        </div>
      </div>
    );
  }

  const person = personQuery.data;

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="border-b border-hairline pb-8">
        <div className="mb-4 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/people" className="hover:text-ink">
            Crew
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink">{person.name}</span>
        </div>

        <div className="flex items-center gap-5">
          {person.profile_url && !avatarBroken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={person.profile_url}
              alt={person.name}
              onError={() => setAvatarBroken(true)}
              className="h-20 w-20 shrink-0 object-cover object-top"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-20 w-20 shrink-0 items-center justify-center border border-hairline bg-mat font-display text-2xl font-medium text-ink"
            >
              {person.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() ?? "")
                .join("")}
            </div>
          )}
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2rem,4vw,3.25rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink outline-none"
          >
            {person.name}
          </h1>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-10 pt-10 lg:grid-cols-12 lg:gap-12">
        <section className="min-w-0 lg:col-span-7">
          <h2 className="mb-5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Related Scene Notes ({person.notes.length})
          </h2>

          {person.notes.length === 0 ? (
            <div className="border border-hairline bg-mat p-6">
              <p className="text-sm text-muted">No published scene notes yet.</p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline border-t border-b border-hairline">
              {person.notes.map((note) => (
                <li key={note.id}>
                  <Link
                    href={`/notes/${encodeURIComponent(note.slug)}`}
                    className="flex flex-col justify-between gap-2 px-2 py-4 transition-colors hover:bg-mat sm:flex-row sm:items-baseline"
                  >
                    <span className="font-display text-xl font-medium text-ink">
                      {note.title}
                    </span>
                    <span className="font-mono text-xs uppercase tracking-[0.06em] text-accent shrink-0">
                      {formatDepartment(note.department)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="min-w-0 lg:col-span-5">
          <section className="border border-hairline bg-mat p-5">
            <h2 className="mb-3 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              Credited Films ({person.credits.length})
            </h2>
            {person.credits.length === 0 ? (
              <p className="text-sm text-muted">No credited films yet.</p>
            ) : (
              <ul className="divide-y divide-hairline">
                {person.credits.map((credit, idx) => (
                  <li
                    key={`${credit.film_id}-${credit.role}-${idx}`}
                    className="flex items-baseline justify-between gap-4 py-3 text-sm"
                  >
                    <Link
                      href={`/films/${encodeURIComponent(credit.film_id)}`}
                      className="font-medium text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
                    >
                      {credit.film_title}
                      {credit.film_year ? ` (${credit.film_year})` : ""}
                    </Link>
                    <span className="font-mono text-xs uppercase text-muted shrink-0">
                      {credit.job_title || formatCreditRole(credit.role)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
