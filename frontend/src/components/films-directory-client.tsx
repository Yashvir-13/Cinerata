"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { EditorialImage } from "./editorial-image";
import { api } from "@/lib/api";
import { formatBudgetTier } from "@/lib/format";
import type { BudgetTier, FilmDirectoryItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const BUDGET_FILTERS: Array<{ value: BudgetTier | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "no_budget", label: "No Budget" },
  { value: "low", label: "Low Budget" },
  { value: "indie", label: "Indie" },
  { value: "studio", label: "Studio" },
];

type FilmSort = "title" | "year_desc" | "notes_desc";

export function FilmsDirectoryClient({
  initialFilms,
}: {
  initialFilms?: FilmDirectoryItem[] | null;
}) {
  const [budget, setBudget] = React.useState<BudgetTier | "">("");
  const [sort, setSort] = React.useState<FilmSort>("title");

  const filmsQuery = useQuery({
    queryKey: ["films-directory"],
    queryFn: ({ signal }) => api.listFilms(signal),
    // Never let an empty build-time snapshot suppress live client fetching for 2 minutes.
    initialData: initialFilms && initialFilms.length > 0 ? initialFilms : undefined,
    staleTime: 120_000,
  });

  const filtered = React.useMemo(() => {
    const rows = filmsQuery.data ?? [];
    const matching = budget ? rows.filter((f) => f.budget_tier === budget) : rows;
    return [...matching].sort((a, b) => {
      if (sort === "year_desc") return (b.year ?? 0) - (a.year ?? 0);
      if (sort === "notes_desc") return b.note_count - a.note_count;
      return a.title.localeCompare(b.title);
    });
  }, [filmsQuery.data, budget, sort]);

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="border-b border-hairline pb-7">
        <div className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <span>Films</span>
        </div>
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2rem,3.8vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
          >
            Films
          </h1>
          <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted tabular-nums">
            {filtered.length} {filtered.length === 1 ? "film" : "films"} with published notes
          </p>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline py-4">
        <div className="flex flex-wrap items-center gap-4" role="group" aria-label="Filter films by budget">
          {BUDGET_FILTERS.map((item) => {
            const active = budget === item.value;
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={active}
                onClick={() => setBudget(item.value)}
                className={cn(
                  "min-h-8 border-b-[1.5px] pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
                  active
                    ? "border-accent text-ink"
                    : "border-transparent text-muted hover:text-ink"
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.06em] text-muted">
          <span>Sort</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as FilmSort)}
            className="min-h-8 border border-hairline bg-bg px-2 py-1 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none cursor-pointer"
          >
            <option value="title">A–Z</option>
            <option value="year_desc">Newest</option>
            <option value="notes_desc">Most notes</option>
          </select>
        </label>
      </div>

      {filmsQuery.isPending ? (
        <div className="grid grid-cols-2 gap-6 pt-10 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="editorial-skeleton aspect-[2/3] w-full" />
          ))}
        </div>
      ) : filmsQuery.error ? (
        <div className="border-b border-hairline py-16 text-center">
          <p className="mb-3 font-display text-2xl text-ink">Could not load films right now.</p>
          <button
            type="button"
            onClick={() => void filmsQuery.refetch()}
            className="border border-hairline px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:border-ink cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="border-b border-hairline py-16 text-center">
          <p className="font-display text-2xl text-ink">No matching films yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 pt-10 md:grid-cols-3 lg:grid-cols-4">
          {filtered.map((film) => (
            <article key={film.id} className="editorial-entry">
              <Link href={`/films/${encodeURIComponent(film.id)}`} className="group block">
                <EditorialImage
                  src={film.poster_url || film.backdrop_url}
                  isPoster={Boolean(film.poster_url)}
                  aspectClass="aspect-[2/3]"
                  alt={`${film.title} poster`}
                  filmTitle={film.title}
                  className="mb-3.5"
                />
                <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
                  <span>{formatBudgetTier(film.budget_tier)}</span>
                  <span>
                    {film.note_count} {film.note_count === 1 ? "note" : "notes"}
                  </span>
                </div>
                <h2 className="editorial-title-link font-display text-xl font-medium leading-snug text-ink">
                  {film.title}
                </h2>
                {film.year && (
                  <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                    {film.year}
                  </p>
                )}
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
