"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";

import { ArrowRight } from "lucide-react";

import { EditorialImage } from "./editorial-image";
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
import { formatBudgetTier, formatDepartment, formatMonthYear } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { BudgetTier, Department, NoteSummary } from "@/lib/types";

const PAGE_SIZE = 12;

const CRAFT_SHELF: Array<{ label: string; href: string; dept: Department }> = [
  { label: "Lighting", href: "/guide/lighting", dept: "lighting" },
  { label: "Camera", href: "/guide/camera", dept: "camera" },
  { label: "Editing", href: "/guide/editing", dept: "editing" },
  { label: "Sound", href: "/guide/sound", dept: "sound" },
  { label: "Color", href: "/guide/color", dept: "color" },
];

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

  // Debounce typing directly into the search bar into URL query params.
  React.useEffect(() => {
    if (inputValue === urlQuery) return;
    const handle = window.setTimeout(() => {
      updateParams({ q: inputValue.trim() });
    }, 320);
    return () => window.clearTimeout(handle);
  }, [inputValue, urlQuery, updateParams]);

  // Cached department counts so empty departments never appear in the filter strip.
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

  // Cached paginated list query — instant hit on Back navigation.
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
      isDefaultList && initialNotes
        ? { pages: [initialNotes], pageParams: [0] }
        : undefined,
    enabled: !isSearchMode,
  });

  // Cached problem search query.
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
    const pages = listQuery.data?.pages ?? [];
    return pages.flat().map(fromNoteSummary);
  }, [isSearchMode, searchQuery.data, listQuery.data]);

  const latestPublished = React.useMemo(() => {
    const first = listQuery.data?.pages?.[0]?.[0];
    return first?.published_at ? formatMonthYear(first.published_at) : "";
  }, [listQuery.data]);

  const emptyMessage = isSearchMode
    ? searchQuery.data?.message || "No matching scene notes yet."
    : "No matching scene notes yet.";

  const isFiltered = Boolean(
    urlQuery.trim() || activeDepartment || activeBudget || urlTag
  );
  const showMagazineShelves = !isSearchMode && !isFiltered && items.length > 0;

  // Curated manual Spotlight Carousel picks up to 4 notes from DISTINCT films,
  // prioritizing widescreen covers + verified quotes so the hero feels like a curated issue.
  const spotlightItems = React.useMemo(() => {
    if (!showMagazineShelves) return [];
    const sorted = [...items].sort((a, b) => {
      const aScore =
        (!a.cover_is_poster && a.cover_url ? 4 : 0) +
        (a.quote ? 2 : 0) +
        (a.budget_tier === "studio" || a.budget_tier === "indie" ? 1 : 0);
      const bScore =
        (!b.cover_is_poster && b.cover_url ? 4 : 0) +
        (b.quote ? 2 : 0) +
        (b.budget_tier === "studio" || b.budget_tier === "indie" ? 1 : 0);
      return bScore - aScore;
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
  }, [items, showMagazineShelves]);

  // Asymmetric Latest Notes: pick a 2/3 lead NOT already shown as Spotlight Slide 1.
  const firstSpotlightId = spotlightItems[0]?.id;
  const nonHeroNotes = React.useMemo(
    () =>
      showMagazineShelves
        ? items.filter((note) => note.id !== firstSpotlightId)
        : [],
    [items, showMagazineShelves, firstSpotlightId]
  );
  const latestLead = showMagazineShelves ? nonHeroNotes[0] ?? items[0] ?? null : null;
  const latestList = showMagazineShelves
    ? nonHeroNotes.slice(1, 5)
    : [];

  // Genuine low-budget / open-movie interview shelf.
  const lowBudgetItems = React.useMemo(
    () => items.filter((n) => n.budget_tier === "low" || n.budget_tier === "no_budget").slice(0, 2),
    [items]
  );

  const featured =
    !showMagazineShelves && viewMode === "editorial" && items.length > 0 ? items[0] : null;
  const rest =
    !showMagazineShelves && viewMode === "editorial" ? items.slice(1) : items;

  const clearAllFilters = () => {
    setInputValue("");
    const next = new URLSearchParams();
    if (viewMode !== "editorial") next.set("view", viewMode);
    if (activeSort !== "newest") next.set("sort", activeSort);
    const qs = next.toString();
    router.replace(qs ? `/?${qs}` : "/", { scroll: false });
  };

  return (
    <div className="pb-20">
      {/* Top editorial stage: Manual Spotlight Carousel + slim Search bar */}
      <div className="mx-auto max-w-[1280px] px-5 pt-8 sm:px-8 sm:pt-10 lg:px-12">
        {showMagazineShelves ? (
          <SpotlightCarousel items={spotlightItems} />
        ) : (
          <section className="border-b border-hairline pb-7">
            <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted tabular-nums">
              {!loading && !error
                ? `${items.length} scene ${items.length === 1 ? "note" : "notes"}${
                    latestPublished ? ` · Updated ${latestPublished}` : ""
                  }`
                : "Scene note archive"}
            </div>
            <h1
              tabIndex={-1}
              className="font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
            >
              How real crews solved the scene.
            </h1>
          </section>
        )}

        <section className="py-6">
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
      </div>

      {/* Magazine Shelves (hidden when actively searching/filtering) */}
      {showMagazineShelves && (
        <>
          {/* Shelf A: Asymmetric 2/3 lead + 1/3 quiet list Latest Notes */}
          {latestLead && (
            <section className="border-t border-hairline">
              <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8 lg:px-12">
                <div className="mb-8 flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-[clamp(1.6rem,2.4vw,2.1rem)] font-medium tracking-[-0.02em] text-ink">
                    Latest Notes
                  </h2>
                  <a
                    href="#archive"
                    className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
                  >
                    View archive
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>

                <div className="grid grid-cols-12 items-start gap-8 lg:gap-10">
                  <article className="editorial-entry col-span-12 lg:col-span-8">
                    <Link
                      href={`/notes/${encodeURIComponent(latestLead.slug)}`}
                      className="group block"
                    >
                      <EditorialImage
                        src={latestLead.cover_url}
                        isPoster={latestLead.cover_is_poster}
                        alt={`${latestLead.film_title} — ${latestLead.title}`}
                        department={latestLead.department}
                        filmTitle={latestLead.film_title}
                        className="mb-4"
                      />
                      <div className="meta-bracket mb-3 flex items-center justify-between gap-3 py-2 font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
                        <span className="text-ink">
                          {formatDepartment(latestLead.department)} ·{" "}
                          {formatBudgetTier(latestLead.budget_tier)}
                        </span>
                        <span>
                          {latestLead.film_title}
                          {latestLead.film_year ? ` (${latestLead.film_year})` : ""}
                        </span>
                      </div>
                      <h3 className="editorial-title-link mb-2 font-display text-[clamp(1.5rem,2.4vw,2rem)] font-medium leading-[1.15] tracking-[-0.02em] text-ink">
                        {latestLead.title}
                      </h3>
                      <p className="max-w-[60ch] text-[0.9375rem] leading-[1.55] text-muted">
                        {latestLead.problem}
                      </p>
                    </Link>
                  </article>

                  <div className="col-span-12 divide-y divide-hairline border-t border-b border-hairline lg:col-span-4">
                    {latestList.map((note) => (
                      <article key={note.id} className="editorial-entry py-4">
                        <Link
                          href={`/notes/${encodeURIComponent(note.slug)}`}
                          className="group block"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                            <span className="text-ink">{formatDepartment(note.department)}</span>
                            <span>{formatBudgetTier(note.budget_tier)}</span>
                          </div>
                          <h3 className="editorial-title-link font-display text-lg font-medium leading-snug text-ink">
                            {note.title}
                          </h3>
                          <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.05em] text-muted tabular-nums">
                            {note.film_title}
                            {note.film_year ? ` (${note.film_year})` : ""}
                          </p>
                        </Link>
                      </article>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Shelf B: Explore by Craft (alternating tonal band) */}
          <section className="border-y border-hairline bg-mat">
            <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8 lg:px-12">
              <div className="mb-7 flex items-baseline justify-between gap-4">
                <h2 className="font-display text-[clamp(1.6rem,2.4vw,2.1rem)] font-medium tracking-[-0.02em] text-ink">
                  Explore by Craft
                </h2>
                <Link
                  href="/guide"
                  className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
                >
                  Read the Guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="grid grid-cols-2 border-t border-l border-hairline sm:grid-cols-3 lg:grid-cols-5">
                {CRAFT_SHELF.map((craft) => {
                  const noteCount = deptQuery.data?.[craft.dept] ?? 0;
                  return (
                    <Link
                      key={craft.dept}
                      href={craft.href}
                      className="flex flex-col justify-between gap-6 border-r border-b border-hairline bg-bg p-5 transition-colors hover:bg-surface-bright"
                    >
                      <span className="font-display text-2xl font-medium text-ink">
                        {craft.label}
                      </span>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
                        {noteCount > 0
                          ? `${noteCount} ${noteCount === 1 ? "note" : "notes"}`
                          : "Guide"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Shelf C: Low Budget Notes */}
          {lowBudgetItems.length > 0 && (
            <section className="border-b border-hairline">
              <div className="mx-auto max-w-[1280px] px-5 py-12 sm:px-8 lg:px-12">
                <div className="mb-8 flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-[clamp(1.6rem,2.4vw,2.1rem)] font-medium tracking-[-0.02em] text-ink">
                    Low Budget Notes
                  </h2>
                  <button
                    type="button"
                    onClick={() => updateParams({ budget_tier: "low" })}
                    className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink cursor-pointer"
                  >
                    Filter low budget
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-x-10 gap-y-10 md:grid-cols-2">
                  {lowBudgetItems.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      variant="editorial"
                      enableViewTransition={false}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {/* Archive section with full filters, sort, and Editorial / List / Contact Sheet toggle */}
      <div id="archive" className="mx-auto max-w-[1280px] px-5 pt-10 sm:px-8 lg:px-12">
        {showMagazineShelves && (
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-[clamp(1.6rem,2.4vw,2.1rem)] font-medium tracking-[-0.02em] text-ink">
              Archive
            </h2>
            <div className="flex items-center gap-5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              <Link href="/films" className="hover:text-ink">
                Films
              </Link>
              <Link href="/people" className="hover:text-ink">
                Crew
              </Link>
            </div>
          </div>
        )}
        <section className="flex flex-col justify-between gap-4 border-b border-hairline py-4 lg:flex-row lg:items-end">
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
            <label className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.06em] text-muted">
              <span>Sort</span>
              <select
                value={activeSort}
                onChange={(event) => {
                  const val = event.target.value as SortOption;
                  updateParams({ sort: val === "newest" ? "" : val });
                }}
                aria-label="Sort scene notes"
                className="min-h-8 border border-hairline bg-bg px-2 py-1 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none cursor-pointer"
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

      {/* Main results surface */}
      <section aria-live="polite" className="min-h-[360px]">
        {loading ? (
          <BrowseSkeleton />
        ) : error ? (
          <div className="border-b border-hairline py-16 text-center">
            <p className="mb-2 font-display text-2xl text-ink">
              Unable to load scene notes right now.
            </p>
            <p className="mx-auto mb-6 max-w-[46ch] text-sm text-muted">{error}</p>
            <Button type="button" variant="outline" onClick={() => void activeQuery.refetch()}>
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="border-b border-hairline py-20 text-center">
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              {isSearchMode ? `Query: "${urlQuery.trim()}"` : "Archive"}
            </p>
            <h2 className="mb-3 font-display text-3xl font-medium text-ink">
              {emptyMessage}
            </h2>
            <p className="mx-auto mb-8 max-w-[46ch] text-[0.9375rem] text-muted">
              {isFiltered
                ? "Try removing a filter or searching with simpler words—or add a verified note from a real interview or shoot."
                : "Submit a real interview, voice note, or transcript to publish the first Scene Note."}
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
                  {featured && <NoteCard note={featured} variant="featured" />}
                  {rest.length > 0 && (
                    <div className="grid grid-cols-1 gap-x-12 gap-y-12 pt-12 md:grid-cols-2">
                      {rest.map((note) => (
                        <NoteCard key={note.id} note={note} variant="editorial" />
                      ))}
                    </div>
                  )}
                </>
              )}

              {viewMode === "list" && (
                <div className="divide-y divide-hairline border-t border-b border-hairline">
                  {items.map((note) => (
                    <NoteCard key={note.id} note={note} variant="list" />
                  ))}
                </div>
              )}

              {viewMode === "contact" && (
                <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((note) => (
                    <NoteCard key={note.id} note={note} variant="contact" />
                  ))}
                </div>
              )}

              {!isSearchMode && listQuery.hasNextPage && (
                <div className="mt-12 flex justify-center">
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
        <div className="mt-14 flex flex-col justify-between gap-3 border-t border-hairline pt-6 sm:flex-row sm:items-center">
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
            <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
              Updated {latestPublished}
            </span>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
