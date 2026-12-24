"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";

import {
  fromNoteSummary,
  fromSearchResult,
  NoteCard,
  type DisplayNoteItem,
} from "./note-card";
import { SearchBar } from "./search-bar";
import { BrowseSkeleton } from "./skeletons";
import { TaxonomyStrip } from "./taxonomy-strip";
import { ViewToggle, type BrowseViewMode } from "./view-toggle";
import { Button } from "./ui/button";
import { api } from "@/lib/api";
import { formatMonthYear } from "@/lib/format";
import type { BudgetTier, Department } from "@/lib/types";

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

function isValidDepartment(val: string): val is Department {
  return (KNOWN_DEPARTMENTS as string[]).includes(val);
}

function isValidBudget(val: string): val is BudgetTier {
  return ["no_budget", "low", "indie", "studio"].includes(val);
}

function isValidView(val: string): val is BrowseViewMode {
  return val === "editorial" || val === "list" || val === "contact";
}

export function BrowseClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlQuery = searchParams.get("q") ?? "";
  const urlDeptRaw = searchParams.get("department") ?? "";
  const urlBudgetRaw = searchParams.get("budget_tier") ?? "";
  const urlTag = searchParams.get("tag") ?? "";
  const urlViewRaw = searchParams.get("view") ?? "editorial";

  const activeDepartment: Department | "" = isValidDepartment(urlDeptRaw) ? urlDeptRaw : "";
  const activeBudget: BudgetTier | "" = isValidBudget(urlBudgetRaw) ? urlBudgetRaw : "";
  const viewMode: BrowseViewMode = isValidView(urlViewRaw) ? urlViewRaw : "editorial";

  const [inputValue, setInputValue] = React.useState(urlQuery);
  const [departments, setDepartments] = React.useState<Department[]>([]);
  const [items, setItems] = React.useState<DisplayNoteItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [emptyMessage, setEmptyMessage] = React.useState<string | null>(null);
  const [latestPublished, setLatestPublished] = React.useState<string>("");
  const [retryTick, setRetryTick] = React.useState(0);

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

  // Load department counts so empty departments never appear in the Browse filter strip.
  React.useEffect(() => {
    const controller = new AbortController();
    api
      .getDepartments(controller.signal)
      .then((counts) => {
        const populated = KNOWN_DEPARTMENTS.filter((dept) => (counts[dept] ?? 0) > 0);
        setDepartments(populated);
      })
      .catch(() => {
        // Keep filter strip minimal if department counts cannot load.
        setDepartments([]);
      });
    return () => controller.abort();
  }, []);

  // Debounce typing directly into the search bar into URL query params.
  React.useEffect(() => {
    if (inputValue === urlQuery) return;
    const handle = window.setTimeout(() => {
      updateParams({ q: inputValue.trim() });
    }, 320);
    return () => window.clearTimeout(handle);
  }, [inputValue, urlQuery, updateParams]);

  // Fetch published notes or run hybrid problem search whenever URL state changes.
  React.useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setEmptyMessage(null);

    const run = async () => {
      try {
        if (urlQuery.trim()) {
          const response = await api.searchNotes(
            {
              q: urlQuery.trim(),
              department: activeDepartment,
              budget_tier: activeBudget,
              limit: 20,
            },
            controller.signal
          );
          if (controller.signal.aborted) return;
          setItems(response.results.map(fromSearchResult));
          setEmptyMessage(
            response.results.length === 0
              ? response.message || "No matching scene notes yet."
              : null
          );
        } else {
          const notes = await api.listNotes(
            {
              department: activeDepartment,
              budget_tier: activeBudget,
              tag: urlTag || undefined,
              sort: "newest",
              limit: 50,
            },
            controller.signal
          );
          if (controller.signal.aborted) return;
          setItems(notes.map(fromNoteSummary));
          if (notes.length > 0 && notes[0].published_at) {
            setLatestPublished(formatMonthYear(notes[0].published_at));
          }
          setEmptyMessage(notes.length === 0 ? "No matching scene notes yet." : null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load scene notes right now. Please try again."
        );
        setItems([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => controller.abort();
  }, [urlQuery, activeDepartment, activeBudget, urlTag, retryTick]);

  const countLabel = String(items.length).padStart(2, "0");
  const isFiltered = Boolean(urlQuery.trim() || activeDepartment || activeBudget || urlTag);
  const featured = viewMode === "editorial" && items.length > 0 ? items[0] : null;
  const rest = viewMode === "editorial" ? items.slice(1) : items;

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-20 sm:px-8 sm:pt-12 lg:px-12">
      {/* Masthead & sharp search bar */}
      <section className="border-b border-hairline pb-8">
        <div className="mb-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-[780px]">
            <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted tabular-nums">
              ARCHIVE
              {latestPublished ? ` / ${latestPublished}` : ""}
              {!loading && !error ? ` · ${countLabel} SCENE ${items.length === 1 ? "NOTE" : "NOTES"}` : ""}
            </div>
            <h1
              tabIndex={-1}
              className="font-display text-[clamp(2rem,3.8vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
            >
              How real crews solved the scene.
            </h1>
          </div>
          <p className="max-w-[38ch] text-[0.9375rem] leading-[1.55] text-muted">
            Short production notes on directing, camera, lighting, editing, sound, and budget constraints—indexed by the problem on set.
          </p>
        </div>

        <SearchBar
          value={inputValue}
          onChange={setInputValue}
          onSubmit={(q) => updateParams({ q: q.trim() })}
          onClear={() => {
            setInputValue("");
            updateParams({ q: "" });
          }}
          isSearching={loading && Boolean(urlQuery.trim())}
        />
      </section>

      {/* Borderless uppercase mono taxonomy strip & view toggle */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline py-4">
        <TaxonomyStrip
          availableDepartments={departments}
          activeDepartment={activeDepartment}
          activeBudget={activeBudget}
          activeTag={urlQuery.trim() ? "" : urlTag}
          onSelectDepartment={(dept) => updateParams({ department: dept })}
          onSelectBudget={(tier) => updateParams({ budget_tier: tier })}
          onClearTag={() => updateParams({ tag: "" })}
        />
        <ViewToggle
          value={viewMode}
          onChange={(nextView) => updateParams({ view: nextView === "editorial" ? "" : nextView })}
        />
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setRetryTick((tick) => tick + 1)}
            >
              Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="border-b border-hairline py-20 text-center">
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              {urlQuery.trim() ? `Query: "${urlQuery.trim()}"` : "Archive"}
            </p>
            <h2 className="mb-3 font-display text-3xl font-medium text-ink">
              {emptyMessage || "No matching scene notes yet."}
            </h2>
            <p className="mx-auto mb-8 max-w-[46ch] text-[0.9375rem] text-muted">
              {isFiltered
                ? "Try removing a filter or searching with simpler words—or add a verified note from a real interview or shoot."
                : "Submit a real interview, voice note, or transcript to publish the first Scene Note."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              {isFiltered && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setInputValue("");
                    router.replace("/", { scroll: false });
                  }}
                >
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
              key={`${viewMode}-${urlQuery}-${activeDepartment}-${activeBudget}-${urlTag}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              className="pt-10"
            >
              {viewMode === "editorial" && (
                <>
                  {featured && <NoteCard note={featured} index={0} variant="featured" />}
                  {rest.length > 0 && (
                    <div className="grid grid-cols-1 gap-x-12 gap-y-12 pt-12 md:grid-cols-2">
                      {rest.map((note, idx) => (
                        <NoteCard
                          key={note.id}
                          note={note}
                          index={idx + 1}
                          variant="editorial"
                        />
                      ))}
                    </div>
                  )}
                </>
              )}

              {viewMode === "list" && (
                <div className="divide-y divide-hairline border-t border-b border-hairline">
                  {items.map((note, idx) => (
                    <NoteCard key={note.id} note={note} index={idx} variant="list" />
                  ))}
                </div>
              )}

              {viewMode === "contact" && (
                <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((note, idx) => (
                    <NoteCard key={note.id} note={note} index={idx} variant="contact" />
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </section>

      {/* Quiet bottom archive line matching Stitch editorial layout */}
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
              Index updated {latestPublished}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
