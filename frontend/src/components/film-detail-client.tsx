"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";

import { EditorialImage } from "./editorial-image";
import { Button } from "./ui/button";
import { api, ApiError } from "@/lib/api";
import { formatBudgetTier, formatCreditRole, formatDepartment } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { FilmDetail } from "@/lib/types";

export function FilmDetailClient({
  id,
  initialFilm,
}: {
  id: string;
  initialFilm?: FilmDetail | null;
}) {
  const filmQuery = useQuery({
    queryKey: queryKeys.film(id),
    queryFn: ({ signal }) => api.getFilm(id, signal),
    initialData: initialFilm ?? undefined,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  });

  if (filmQuery.isPending) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8 lg:px-12">
        <div className="editorial-skeleton mb-6 h-12 w-72" />
        <div className="editorial-skeleton h-80 w-full" />
      </div>
    );
  }

  if (filmQuery.error || !filmQuery.data) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          404 / Not Found
        </p>
        <h1 className="mb-4 font-display text-4xl font-medium text-ink">
          Film not found.
        </h1>
        <Button asChild variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Browse
          </Link>
        </Button>
      </div>
    );
  }

  const film = filmQuery.data;
  const heroBackdrop = film.backdrop_url || null;

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="border-b border-hairline pb-8">
        <div className="mb-4 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <Link href="/films" className="hover:text-ink">
            Films
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink">{film.title}</span>
        </div>

        {heroBackdrop && (
          <div className="mb-7 border border-hairline bg-mat p-2 sm:p-3">
            <div className="aspect-[16/9] w-full overflow-hidden bg-surface-high">
              {/* Native 16:9 TMDB backdrop displayed unaltered */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroBackdrop}
                alt={`${film.title} backdrop`}
                fetchPriority="high"
                className="block h-full w-full object-cover"
              />
            </div>
          </div>
        )}

        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h1
              tabIndex={-1}
              className="mb-3 font-display text-[clamp(2rem,4vw,3.25rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink outline-none"
            >
              {film.title}
              {film.year ? (
                <span className="ml-3 font-mono text-lg font-normal text-muted tabular-nums">
                  {film.year}
                </span>
              ) : null}
            </h1>
            <Link
              href={`/?budget_tier=${encodeURIComponent(film.budget_tier)}`}
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted underline decoration-hairline underline-offset-4 hover:text-ink hover:decoration-accent"
            >
              {formatBudgetTier(film.budget_tier)}
            </Link>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/submit">Add a note for this film</Link>
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-12 items-start gap-10 pt-10 lg:gap-12">
        <section className="col-span-12 lg:col-span-8">
          <h2 className="mb-5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Scene Notes ({film.notes.length})
          </h2>

          {film.notes.length === 0 ? (
            <div className="border border-hairline bg-mat p-6">
              <p className="text-sm text-muted">
                No published scene notes for this film yet.{" "}
                <Link href="/submit" className="text-ink underline underline-offset-4">
                  Submit the first note
                </Link>
                .
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-hairline border-t border-b border-hairline">
              {film.notes.map((note) => (
                <li key={note.id}>
                  <Link
                    href={`/notes/${encodeURIComponent(note.slug)}`}
                    className="group grid grid-cols-12 items-center gap-4 px-2 py-4 transition-colors hover:bg-mat"
                  >
                    {(note.cover_url || note.backdrop_url) && (
                      <div className="col-span-4 border border-hairline bg-mat p-1 sm:col-span-3">
                        <div className="aspect-[16/9] w-full overflow-hidden bg-surface-high">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={note.backdrop_url || note.cover_url || ""}
                            alt={`${film.title} — ${note.title}`}
                            loading="lazy"
                            className="block h-full w-full object-cover"
                          />
                        </div>
                      </div>
                    )}
                    <div
                      className={
                        note.cover_url || note.backdrop_url
                          ? "col-span-8 sm:col-span-9"
                          : "col-span-12"
                      }
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                        <span className="text-accent">{formatDepartment(note.department)}</span>
                        {note.source_name && <span>· {note.source_name}</span>}
                      </div>
                      <span className="font-display text-xl font-medium text-ink group-hover:underline group-hover:decoration-accent group-hover:underline-offset-4">
                        {note.title}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="col-span-12 space-y-6 lg:col-span-4">
          {(film.poster_url || film.cover_url) && (
            <EditorialImage
              src={film.poster_url || film.cover_url}
              isPoster={Boolean(film.poster_url)}
              alt={`${film.title} ${film.poster_url ? "poster" : "interview frame"}`}
              filmTitle={film.title}
              aspectClass={film.poster_url ? "aspect-[2/3]" : "aspect-[16/9]"}
            />
          )}

          {film.credits.length > 0 && (
            <section className="border border-hairline bg-mat p-5">
              <h2 className="mb-3 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                Credits
              </h2>
              <ul className="space-y-2.5 text-sm">
                {film.credits.map((credit, idx) => (
                  <li
                    key={`${credit.person_id}-${credit.role}-${idx}`}
                    className="flex items-baseline justify-between gap-4"
                  >
                    <span className="text-muted">
                      {credit.job_title || formatCreditRole(credit.role)}
                    </span>
                    <Link
                      href={`/people/${encodeURIComponent(credit.person_id)}`}
                      className="text-right text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
                    >
                      {credit.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
