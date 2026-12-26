"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import {
  fromNoteSummary,
  fromSearchResult,
  NoteCard,
  type DisplayNoteItem,
} from "./note-card";
import { SearchBar } from "./search-bar";
import { BrowseSkeleton } from "./skeletons";
import { SpotlightCarousel } from "./spotlight-carousel";
import { TaxonomyStrip } from "./taxonomy-strip";
import { ViewToggle, type BrowseViewMode } from "./view-toggle";
import { Button } from "./ui/button";
import { api } from "@/lib/api";
import { formatMonthYear } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { BudgetTier, Department, NoteSummary } from "@/lib/types";

const PAGE_SIZE = 24;

const KNOWN_DEPARTMENTS: Department[] = [
  "directing",
  "writing",
  "production",
  "camera",
  "lighting",
  "production_design",
  "costume",
  "editing",
  "color",
  "sound",
  "music",
  "vfx",
  "budget",
];

type SortOption = "newest" | "oldest" | "title";

function isValidDepartment(val: string): val is Department {
  return (KNOWN_DEPARTMENTS as string[]).includes(val);
}

function isValidBudget(val: string): val is BudgetTier {
  return ["no_budget", "low", "indie", "studio"].includes(val);
}

function isValidView(val: string): val is BrowseViewMode {
  return val === "editorial" || val === "list" || val === "contact";
}

function isValidSort(val: string): val is SortOption {
  return val === "newest" || val === "oldest" || val === "title";
}

interface BrowseClientProps {
  initialDepartments?: Partial<Record<Department, number>> | null;
  initialNotes?: NoteSummary[] | null;
}

export function BrowseClient({ initialDepartments, initialNotes }: BrowseClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const urlQuery = searchParams.get("q") ?? "";
  const urlDeptRaw = searchParams.get("department") ?? "";
  const urlBudgetRaw = searchParams.get("budget_tier") ?? "";
  const urlTag = searchParams.get("tag") ?? "";
  const urlSortRaw = searchParams.get("sort") ?? "newest";
  const urlViewRaw = searchParams.get("view") ?? "editorial";

  const activeDepartment: Department | "" = isValidDepartment(urlDeptRaw) ? urlDeptRaw : "";
  const activeBudget: BudgetTier | "" = isValidBudget(urlBudgetRaw) ? urlBudgetRaw : "";
  const activeSort: SortOption = isValidSort(urlSortRaw) ? urlSortRaw : "newest";
  const viewMode: BrowseViewMode = isValidView(urlViewRaw) ? urlViewRaw : "editorial";

  const isSearchMode = urlQuery.trim().length > 0;
  const isDefaultList =
    !isSearchMode && !activeDepartment && !activeBudget && !urlTag && activeSort === "newest";

  const [inputValue, setInputValue] = React.useState(urlQuery);

  React.useEffect(() => {
    setInputValue(urlQuery);
  }, [urlQuery]);

  const updateParams = React.useCallback(
    (patch: Record<string, string>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(patch)) {
        if (val) {
          next.set(key, val);
        } else {
          next.delete(key);
        }
      }
      const qs = next.toString();
      router.replace(qs ? `/?${qs}` : "/", { scroll: false });
    },
    [router, searchParams]
  );

  React.useEffect(() => {
    if (inputValue === urlQuery) return;
    const handle = window.setTimeout(() => {
      updateParams({ q: inputValue.trim() });
    }, 320);
    return () => window.clearTimeout(handle);
  }, [inputValue, urlQuery, updateParams]);

  const deptQuery = useQuery({
    queryKey: queryKeys.departments,
    queryFn: ({ signal }) => api.getDepartments(signal),
    initialData: initialDepartments ?? undefined,
    staleTime: 120_000,
  });

  const departments = React.useMemo(() => {
    const counts = deptQuery.data ?? {};
    return KNOWN_DEPARTMENTS.filter((dept) => (counts[dept] ?? 0) > 0);
  }, [deptQuery.data]);

  const listQuery = useInfiniteQuery({
    queryKey: queryKeys.notesInfinite({
      department: activeDepartment,
      budget_tier: activeBudget,
      tag: urlTag,
      sort: activeSort,
      limit: PAGE_SIZE,
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api.listNotes(
        {
          department: activeDepartment,
          budget_tier: activeBudget,
          tag: urlTag || undefined,
          sort: activeSort,
          limit: PAGE_SIZE,
          offset: pageParam,
        },
        signal
      ),
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === PAGE_SIZE ? allPages.length * PAGE_SIZE : undefined,
    initialData:
      isDefaultList && initialNotes && initialNotes.length > 0
        ? { pages: [initialNotes], pageParams: [0] }
        : undefined,
    enabled: !isSearchMode,
  });

  const searchQuery = useQuery({
    queryKey: queryKeys.search({
      q: urlQuery,
      department: activeDepartment,
      budget_tier: activeBudget,
      limit: 20,
    }),
    queryFn: ({ signal }) =>
      api.searchNotes(
        {
          q: urlQuery.trim(),
          department: activeDepartment,
          budget_tier: activeBudget,
          limit: 20,
        },
        signal
      ),
    enabled: isSearchMode,
  });

  const activeQuery = isSearchMode ? searchQuery : listQuery;
  const loading = activeQuery.isPending;
  const error = activeQuery.error
    ? activeQuery.error instanceof Error
      ? activeQuery.error.message
      : "Could not load scene notes right now. Please try again."
    : null;

  const items: DisplayNoteItem[] = React.useMemo(() => {
    if (isSearchMode) {
      return (searchQuery.data?.results ?? []).map(fromSearchResult);
    }
    return (listQuery.data?.pages ?? []).flat().map(fromNoteSummary);
  }, [isSearchMode, searchQuery.data, listQuery.data]);

  const latestPublished = React.useMemo(() => {
    const all = (listQuery.data?.pages ?? []).flat();
    let newestMs = 0;
    let newestIso: string | null = null;
    for (const row of all) {
      if (!row.published_at) continue;
      const ms = new Date(row.published_at).getTime();
      if (!Number.isNaN(ms) && ms > newestMs) {
        newestMs = ms;
        newestIso = row.published_at;
      }
    }
    return newestIso ? formatMonthYear(newestIso) : "";
  }, [listQuery.data]);

  const isFiltered = Boolean(urlQuery.trim() || activeDepartment || activeBudget || urlTag);
  const showHeroAndHighlights = !isSearchMode && !isFiltered && items.length > 0;

  // Curate up to 4 Hero slides from DISTINCT films, prioritizing playable video breakdowns
  // and native 16:9 widescreen stills so the hero always feels alive and cinematic.
  const spotlightItems = React.useMemo(() => {
    if (!showHeroAndHighlights) return [];
    const sorted = [...items].sort((a, b) => {
      const score = (n: DisplayNoteItem) =>
        (n.has_video ? 8 : 0) +
        (n.has_comparison ? 4 : 0) +
        (!n.cover_is_poster && n.cover_url ? 4 : 0) +
        (n.quote ? 2 : 0);
      return score(b) - score(a);
    });
    const picked: DisplayNoteItem[] = [];
    const seenFilms = new Set<string>();
    for (const candidate of sorted) {
      if (seenFilms.has(candidate.film_title)) continue;
      picked.push(candidate);
      seenFilms.add(candidate.film_title);
      if (picked.length === 4) break;
    }
    return picked.length > 0 ? picked : sorted.slice(0, 4);
  }, [items, showHeroAndHighlights]);

  // Strict deduplication on default homepage: none of the Hero slides repeat in Highlights
  // or Archive, and Highlights never repeat in Archive.
  const heroIds = React.useMemo(
    () => new Set(spotlightItems.map((n) => n.id)),
    [spotlightItems]
  );
  const highlightItems = React.useMemo(() => {
    if (!showHeroAndHighlights) return [];
    const pool = items.filter((n) => !heroIds.has(n.id));
    const ranked = [...pool].sort((a, b) => {
      const score = (n: DisplayNoteItem) =>
        (n.has_video ? 6 : 0) +
        (n.has_comparison ? 4 : 0) +
        (!n.cover_is_poster && n.cover_url ? 3 : 0);
      return score(b) - score(a);
    });
    const picked: DisplayNoteItem[] = [];
    const seenFilms = new Set<string>();
    for (const candidate of ranked) {
      if (seenFilms.has(candidate.film_title)) continue;
      picked.push(candidate);
      seenFilms.add(candidate.film_title);
      if (picked.length === 4) break;
    }
    return picked;
  }, [items, showHeroAndHighlights, heroIds]);

  const archiveItems = React.useMemo(() => {
    if (!showHeroAndHighlights) return items;
    const excluded = new Set<string>([
      ...heroIds,
      ...highlightItems.map((n) => n.id),
    ]);
    return items.filter((n) => !excluded.has(n.id));
  }, [items, showHeroAndHighlights, heroIds, highlightItems]);

  const featuredArchive =
    !showHeroAndHighlights && viewMode === "editorial" && archiveItems.length > 0
      ? archiveItems[0]
      : null;
  const restArchive =
    !showHeroAndHighlights && viewMode === "editorial"
      ? archiveItems.slice(1)
      : archiveItems;

  const emptyMessage = isSearchMode
    ? searchQuery.data?.message || "No matching scene notes yet."
    : "No matching scene notes yet.";

  const clearAllFilters = () => {
    setInputValue("");
    const next = new URLSearchParams();
    if (viewMode !== "editorial") next.set("view", viewMode);
    if (activeSort !== "newest") next.set("sort", activeSort);
    const qs = next.toString();
    router.replace(qs ? `/?${qs}` : "/", { scroll: false });
  };

  const revealMotion = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="pb-24">
      {/* Full-bleed cinema hero on default view; quiet editorial title when searching/filtering */}
      {showHeroAndHighlights ? (
        <SpotlightCarousel items={spotlightItems} />
      ) : (
        <section className="mx-auto max-w-[1440px] px-5 pt-24 pb-6 sm:px-8 lg:px-12">
          <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.09em] text-muted tabular-nums">
            {!loading && !error
              ? `${items.length} scene ${items.length === 1 ? "note" : "notes"}${
                  latestPublished ? ` · Updated ${latestPublished}` : ""
                }`
              : "Scene note archive"}
          </div>
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2rem,3.8vw,3rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink outline-none"
          >
            How real crews solved the scene.
          </h1>
        </section>
      )}

      {/* Clean open search bar */}
      <section className="mx-auto max-w-[1440px] px-5 pt-8 pb-4 sm:px-8 lg:px-12">
        <SearchBar
          value={inputValue}
          onChange={setInputValue}
          onSubmit={(q) => updateParams({ q: q.trim() })}
          onClear={() => {
            setInputValue("");
            updateParams({ q: "" });
          }}
          isSearching={searchQuery.isFetching && isSearchMode}
        />
      </section>

      {/* Section 1 of 2: Curated Video & Scene Highlights (zero duplicates with Hero Slide 1) */}
      {showHeroAndHighlights && highlightItems.length > 0 && (
        <motion.section
          {...revealMotion}
          className="mx-auto max-w-[1440px] px-5 pt-12 pb-16 sm:px-8 lg:px-12"
        >
          <div className="mb-8 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-[clamp(1.65rem,2.5vw,2.2rem)] font-medium tracking-[-0.025em] text-ink">
              Highlights
            </h2>
            <a
              href="#archive"
              className="font-mono text-[11px] uppercase tracking-[0.09em] text-muted transition-colors hover:text-ink"
            >
              Jump to archive ↓
            </a>
          </div>

          <div className="grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2">
            {highlightItems.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                variant="editorial"
                enableViewTransition={false}
              />
            ))}
          </div>
        </motion.section>
      )}

      {/* Section 2 of 2: Full Archive (deduplicated on default view; full library when filtering) */}
      <div
        id="archive"
        className="mx-auto max-w-[1440px] px-5 pt-10 sm:px-8 lg:px-12"
      >
        {showHeroAndHighlights && (
          <div className="mb-5 flex items-baseline justify-between gap-4 border-t border-hairline pt-12">
            <h2 className="font-display text-[clamp(1.65rem,2.5vw,2.2rem)] font-medium tracking-[-0.025em] text-ink">
              Archive
            </h2>
            <div className="flex items-center gap-6 font-mono text-[11px] uppercase tracking-[0.09em] text-muted">
              <Link href="/films" className="hover:text-ink">
                Films
              </Link>
              <Link href="/people" className="hover:text-ink">
                Crew
              </Link>
            </div>
          </div>
        )}

        <section className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 lg:flex-row lg:items-end">
          <TaxonomyStrip
            availableDepartments={departments}
            activeDepartment={activeDepartment}
            activeBudget={activeBudget}
            activeTag={isSearchMode ? "" : urlTag}
            hasActiveFilters={isFiltered}
            onSelectDepartment={(dept) => updateParams({ department: dept })}
            onSelectBudget={(tier) => updateParams({ budget_tier: tier })}
            onClearTag={() => updateParams({ tag: "" })}
            onClearAll={clearAllFilters}
          />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 shrink-0">
            {!isSearchMode && (
              <label className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                <span>Sort</span>
                <select
                  value={activeSort}
                  onChange={(event) => {
                    const val = event.target.value as SortOption;
                    updateParams({ sort: val === "newest" ? "" : val });
                  }}
                  aria-label="Sort scene notes"
                  className="min-h-8 border-b border-hairline bg-transparent px-1 py-1 font-mono text-[11px] uppercase text-ink focus:border-ink focus:outline-none cursor-pointer"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="title">A–Z</option>
                </select>
              </label>
            )}

            <ViewToggle
              value={viewMode}
              onChange={(nextView) =>
                updateParams({ view: nextView === "editorial" ? "" : nextView })
              }
            />
          </div>
        </section>

        <section aria-live="polite" className="min-h-[280px]">
          {loading ? (
            <BrowseSkeleton />
          ) : error ? (
            <div className="py-16 text-center">
              <p className="mb-2 font-display text-2xl text-ink">
                Unable to load scene notes right now.
              </p>
              <p className="mx-auto mb-6 max-w-[46ch] text-sm text-muted">{error}</p>
              <Button type="button" variant="outline" onClick={() => void activeQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : archiveItems.length === 0 ? (
            showHeroAndHighlights ? (
              <div className="py-12 text-center">
                <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
                  All {items.length} published {items.length === 1 ? "note is" : "notes are"} featured above.
                </p>
              </div>
            ) : (
              <div className="py-20 text-center">
                <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                  {isSearchMode ? `Query: "${urlQuery.trim()}"` : "Archive"}
                </p>
                <h2 className="mb-3 font-display text-3xl font-medium text-ink">
                  {emptyMessage}
                </h2>
                <p className="mx-auto mb-8 max-w-[46ch] text-[0.9375rem] text-muted">
                  {isFiltered
                    ? "Try removing a filter or searching with simpler words—or add a verified note from a real interview or shoot."
                    : "Submit a real interview, voice note, or transcript to publish the next Scene Note."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-4">
                  {isFiltered && (
                    <Button type="button" variant="outline" onClick={clearAllFilters}>
                      Clear filters
                    </Button>
                  )}
                  <Button asChild variant="accent">
                    <Link href="/submit">Submit a Scene Note</Link>
                  </Button>
                </div>
              </div>
            )
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${viewMode}-${urlQuery}-${activeDepartment}-${activeBudget}-${urlTag}-${activeSort}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                className="pt-10"
              >
                {viewMode === "editorial" && (
                  <>
                    {featuredArchive && <NoteCard note={featuredArchive} variant="featured" />}
                    {restArchive.length > 0 && (
                      <div className="grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-4">
                        {restArchive.map((note) => (
                          <NoteCard key={note.id} note={note} variant="editorial" />
                        ))}
                      </div>
                    )}
                  </>
                )}

                {viewMode === "list" && (
                  <div className="divide-y divide-hairline">
                    {archiveItems.map((note) => (
                      <NoteCard key={note.id} note={note} variant="list" />
                    ))}
                  </div>
                )}

                {viewMode === "contact" && (
                  <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                    {archiveItems.map((note) => (
                      <NoteCard key={note.id} note={note} variant="contact" />
                    ))}
                  </div>
                )}

                {!isSearchMode && listQuery.hasNextPage && (
                  <div className="mt-14 flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={listQuery.isFetchingNextPage}
                      onClick={() => void listQuery.fetchNextPage()}
                    >
                      {listQuery.isFetchingNextPage ? "Loading more..." : "Load more notes"}
                    </Button>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </section>

        {!loading && !error && items.length > 0 && (
          <div className="mt-16 flex flex-col justify-between gap-3 border-t border-hairline pt-6 sm:flex-row sm:items-center">
            <p className="text-sm text-muted">
              Missing a breakdown from a real shoot or interview?{" "}
              <Link
                href="/submit"
                className="text-ink underline decoration-accent underline-offset-4 hover:text-accent"
              >
                Submit a scene note →
              </Link>
            </p>
            {latestPublished && (
              <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
                Updated {latestPublished}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
