"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Copy, Link2 } from "lucide-react";

import { BeforeAfterSlider } from "./before-after-slider";
import { GuideDiagramBySlug } from "./guide/guide-diagrams";
import { NoteDetailSkeleton } from "./skeletons";
import { StickyTechRail } from "./sticky-tech-rail";
import { VideoEmbed } from "./video-embed";
import { Button } from "./ui/button";
import { api, ApiError } from "@/lib/api";
import { GUIDE_TOPICS, type GuideSlug } from "@/data/guide-topics";
import {
  estimateReadingTime,
  formatDepartment,
  formatMonthYear,
  msToMmss,
  resolveMediaUrl,
  safeViewTransitionName,
} from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";
import type { NoteDetail, QuoteItem } from "@/lib/types";

function QuoteBlock({
  item,
  fallbackSourceName,
  onJump,
}: {
  item: QuoteItem;
  fallbackSourceName?: string | null;
  onJump: (ms: number) => void;
}) {
  const [quoteCopied, setQuoteCopied] = React.useState(false);
  const sourceLabel = item.source_name || fallbackSourceName || null;
  const attribution = [
    item.speaker && item.speaker_role
      ? `${item.speaker}, ${item.speaker_role}`
      : item.speaker,
    sourceLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleCopyQuote = async () => {
    const parts = [`"${item.quote}"`];
    if (attribution) parts.push(`— ${attribution}`);
    if (typeof window !== "undefined") parts.push(window.location.href);
    try {
      await navigator.clipboard.writeText(parts.join("\n"));
      setQuoteCopied(true);
      window.setTimeout(() => setQuoteCopied(false), 1800);
    } catch {
      // Ignore clipboard denials in restricted browser contexts.
    }
  };

  return (
    <blockquote
      className={
        item.verified
          ? "border-l-2 border-[var(--note-accent,var(--accent))] py-1 pl-5"
          : "border-l-2 border-check py-1 pl-5"
      }
    >
      <p className="mb-3 font-display text-[1.28rem] italic leading-[1.52] text-ink">
        &ldquo;{item.quote}&rdquo;
      </p>
      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums sm:flex-nowrap">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          {attribution && <span className="text-ink/85">{attribution}</span>}
          {item.start_ms > 0 && (
            <button
              type="button"
              onClick={() => onJump(item.start_ms)}
              className="text-[var(--note-accent,var(--accent))] underline decoration-[var(--note-accent,var(--accent))] underline-offset-4 hover:opacity-75 cursor-pointer"
            >
              {msToMmss(item.start_ms)}
            </button>
          )}
          {item.verified ? (
            <span
              title="Checked against original source"
              aria-label="Verified against original source"
              className="inline-flex items-center text-muted/75"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-check-ink">
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              Needs check
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleCopyQuote()}
          aria-label="Copy quote with attribution"
          className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted transition-colors hover:text-ink cursor-pointer whitespace-nowrap"
        >
          {quoteCopied ? (
            <>
              <Check className="h-3 w-3 text-ink" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy quote</span>
            </>
          )}
        </button>
      </footer>
    </blockquote>
  );
}

export function NoteBreakdownClient({
  slug,
  initialNote,
}: {
  slug: string;
  initialNote?: NoteDetail | null;
}) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [seekMs, setSeekMs] = React.useState<number | null>(null);
  const [seekCounter, setSeekCounter] = React.useState(0);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const noteQuery = useQuery({
    queryKey: queryKeys.noteDetail(slug),
    queryFn: ({ signal }) => api.getNoteBySlug(slug, signal),
    initialData: initialNote ?? undefined,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  });

  const note = noteQuery.data ?? null;
  const loading = noteQuery.isPending;
  const notFound = noteQuery.error instanceof ApiError && noteQuery.error.status === 404;
  const error =
    noteQuery.error && !notFound
      ? noteQuery.error instanceof Error
        ? noteQuery.error.message
        : "Could not load this scene note right now."
      : null;

  const relatedQuery = useQuery({
    queryKey: queryKeys.notes({ department: note?.department, limit: 6 }),
    queryFn: ({ signal }) =>
      api.listNotes({ department: note!.department, limit: 6 }, signal),
    enabled: Boolean(note?.department),
  });

  const correctionsQuery = useQuery({
    queryKey: ["note-corrections", slug],
    queryFn: ({ signal }) => api.listPublicCorrections(slug, signal),
    enabled: Boolean(note?.status === "published"),
    staleTime: 60_000,
  });

  const endSentinelRef = React.useRef<HTMLDivElement>(null);

  // Support `?t=135` deep-links straight into the embedded video timestamp.
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const rawT = new URLSearchParams(window.location.search).get("t");
    if (!rawT) return;
    const seconds = Number(rawT);
    if (Number.isFinite(seconds) && seconds > 0) {
      setSeekMs(Math.floor(seconds) * 1000);
      setSeekCounter((count) => count + 1);
    }
  }, [slug]);

  // Cookieless view event (deduped per tab session so refreshes don't inflate counts).
  React.useEffect(() => {
    if (!note || note.status !== "published" || typeof window === "undefined") return;
    const key = `cinerata:viewed:${note.id}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Ignore storage failures in private browsers.
    }
    void api.recordNoteEvent(note.id, "view").catch(() => undefined);
  }, [note]);

  // Cookieless read-completion marker when the reader reaches the end of the breakdown.
  React.useEffect(() => {
    const el = endSentinelRef.current;
    if (!el || !note || note.status !== "published" || typeof window === "undefined") return;
    const key = `cinerata:read:${note.id}`;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        try {
          if (window.sessionStorage.getItem(key)) return;
          window.sessionStorage.setItem(key, "1");
        } catch {
          // Ignore storage failures.
        }
        void api.recordNoteEvent(note.id, "read_complete").catch(() => undefined);
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [note]);

  const related = React.useMemo(() => {
    if (!note || !relatedQuery.data) return [];
    return relatedQuery.data.filter((item) => item.slug !== note.slug).slice(0, 3);
  }, [note, relatedQuery.data]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Silently ignore clipboard failures in restricted browsers.
    }
  };

  const handleJump = (ms: number) => {
    setSeekMs(ms);
    setSeekCounter((count) => count + 1);
  };

  const sortedQuotes = React.useMemo(
    () => (note ? [...note.quotes].sort((a, b) => a.start_ms - b.start_ms) : []),
    [note]
  );

  // Memoized so StickyTechRail keeps one IntersectionObserver instance across seeks.
  const hasFailed = Boolean(note?.failed_attempt?.trim());
  const hasLesson = Boolean(note?.lesson?.trim());
  const chapters = React.useMemo(
    () => [
      {
        id: "sec-problem",
        label: "Problem",
        startMs: sortedQuotes[0]?.start_ms > 0 ? sortedQuotes[0].start_ms : null,
      },
      ...(hasFailed
        ? [
            {
              id: "sec-failed",
              label: "What Failed",
              startMs: sortedQuotes[1]?.start_ms > 0 ? sortedQuotes[1].start_ms : null,
            },
          ]
        : []),
      {
        id: "sec-fixed",
        label: "How We Fixed It",
        startMs: sortedQuotes[hasFailed ? 2 : 1]?.start_ms > 0
          ? sortedQuotes[hasFailed ? 2 : 1].start_ms
          : null,
      },
      ...(hasLesson
        ? [
            {
              id: "sec-lesson",
              label: "Lesson",
              startMs: sortedQuotes[3]?.start_ms > 0 ? sortedQuotes[3].start_ms : null,
            },
          ]
        : []),
    ],
    [sortedQuotes, hasFailed, hasLesson]
  );

  if (loading) {
    return <NoteDetailSkeleton />;
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          404 / Not Found
        </p>
        <h1 className="mb-4 font-display text-4xl font-medium text-ink">
          This scene note could not be found.
        </h1>
        <p className="mx-auto mb-8 max-w-[46ch] text-muted">
          It may still be in review or the link might have changed.
        </p>
        <Button asChild variant="outline">
          <Link href="/">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Browse
          </Link>
        </Button>
      </div>
    );
  }

  if (error || !note) {
    return (
      <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
        <h1 className="mb-3 font-display text-3xl font-medium text-ink">
          Could not load this scene note.
        </h1>
        <p className="mx-auto mb-8 max-w-[46ch] text-muted">
          {error || "Please try again in a moment."}
        </p>
        <Button asChild variant="outline">
          <Link href="/">Back to Browse</Link>
        </Button>
      </div>
    );
  }

  const beforeMedia = note.media.find((item) => item.kind === "before");
  const afterMedia = note.media.find((item) => item.kind === "after");
  const coverMedia =
    afterMedia ||
    note.media.find((item) => item.kind === "bts") ||
    beforeMedia ||
    null;
  const backdropUrl = coverMedia
    ? resolveMediaUrl(coverMedia.storage_key, coverMedia.preview_url)
    : note.backdrop_url ?? null;
  const posterUrl = note.poster_url ?? null;
  const readingTime = estimateReadingTime([
    note.problem,
    note.failed_attempt,
    note.fix,
    note.lesson,
    ...note.quotes.map((q) => q.quote),
  ]);
  const updatedLabel = formatMonthYear(note.updated_at || note.published_at || note.created_at);
  const galleryMedia = note.media.filter((item) => item.kind === "bts" || item.kind === "clip");
  const hasVideoTimestamps = sortedQuotes.some((q) => q.start_ms > 0);
  const embedUrl = note.source_embed_url || note.source_url;

  const filmLine = `${note.film_title}${note.film_year ? ` (${note.film_year})` : ""}`;
  const titleVt = safeViewTransitionName("note-title", note.slug);
  // Apply optional hand-curated film LUT accent gently without altering images or readability.
  const filmAccent =
    mounted && resolvedTheme === "dark"
      ? note.accent_dark ?? undefined
      : mounted
        ? note.accent_light ?? undefined
        : undefined;
  const articleStyle = filmAccent
    ? ({ "--note-accent": filmAccent } as React.CSSProperties)
    : undefined;

  return (
    <article style={articleStyle} className="note-lut-wash">
      <div className="mx-auto max-w-[1440px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      {/* Breadcrumb & title masthead */}
      <header className="pb-8">
        <div className="mb-4 flex flex-wrap items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            href={`/?department=${encodeURIComponent(note.department)}`}
            className="text-[var(--note-accent,var(--accent))] hover:opacity-80"
          >
            {formatDepartment(note.department)}
          </Link>
          <span aria-hidden="true">/</span>
          {note.film_id ? (
            <Link
              href={`/films/${encodeURIComponent(note.film_id)}`}
              className="hover:text-ink underline decoration-hairline underline-offset-4 hover:decoration-[var(--note-accent,var(--accent))]"
            >
              {filmLine}
            </Link>
          ) : (
            <span>{filmLine}</span>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1
            tabIndex={-1}
            style={{ viewTransitionName: titleVt }}
            className="max-w-[26ch] font-display text-[clamp(2.1rem,4.4vw,3.6rem)] font-medium leading-[1.04] tracking-[-0.03em] text-ink text-balance outline-none w-fit"
          >
            {note.title}
          </h1>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted transition-colors hover:text-ink cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-ink" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy link</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Open 2-column reading layout */}
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-16">
        <div className="min-w-0 lg:col-span-8">
          <VideoEmbed
            sourceUrl={embedUrl}
            sourceName={note.source_name}
            filmTitle={note.film_title}
            backdropUrl={backdropUrl}
            posterUrl={posterUrl}
            posterAlt={coverMedia?.caption || `${note.film_title} still`}
            readingTime={readingTime}
            updatedLabel={updatedLabel}
            seekMs={seekMs}
            seekCounter={seekCounter}
          />

          {/* Jump-to-quote timestamp strip (only shown when real video timestamps exist) */}
          {hasVideoTimestamps && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hairline py-4">
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                Jump to quote
              </span>
              {sortedQuotes
                .filter((q) => q.start_ms > 0)
                .map((q, idx) => {
                  const isActive = seekMs === q.start_ms;
                  return (
                    <button
                      key={`${q.start_ms}-${idx}`}
                      type="button"
                      onClick={() => handleJump(q.start_ms)}
                      className={
                        isActive
                          ? "border-b-[1.5px] border-[var(--note-accent,var(--accent))] pb-0.5 font-mono text-xs text-ink tabular-nums cursor-pointer"
                          : "border-b border-transparent pb-0.5 font-mono text-xs text-muted transition-colors hover:text-ink tabular-nums cursor-pointer"
                      }
                    >
                      {msToMmss(q.start_ms)}
                    </button>
                  );
                })}
            </div>
          )}

          {/* Quote-first breakdown (68ch reading measure; hides empty optional sections) */}
          <div className="max-w-[68ch] divide-y divide-hairline">
            <section id="sec-problem" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--note-accent,var(--accent))]">
                  Problem
                </h2>
                {sortedQuotes[0]?.start_ms > 0 && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[0].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    {msToMmss(sortedQuotes[0].start_ms)}
                  </button>
                )}
              </div>
              {sortedQuotes[0] && (
                <div className="mb-5">
                  <QuoteBlock
                    item={sortedQuotes[0]}
                    fallbackSourceName={note.source_name}
                    onJump={handleJump}
                  />
                </div>
              )}
              <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.problem}</p>
            </section>

            {hasFailed && (
              <section id="sec-failed" className="scroll-mt-24 py-10">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                    What Failed
                  </h2>
                  {sortedQuotes[1]?.start_ms > 0 && (
                    <button
                      type="button"
                      onClick={() => handleJump(sortedQuotes[1].start_ms)}
                      className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                    >
                      {msToMmss(sortedQuotes[1].start_ms)}
                    </button>
                  )}
                </div>
                {sortedQuotes[1] && (
                  <div className="mb-5">
                    <QuoteBlock
                      item={sortedQuotes[1]}
                      fallbackSourceName={note.source_name}
                      onJump={handleJump}
                    />
                  </div>
                )}
                <p className="text-[1.0625rem] leading-[1.7] text-ink">
                  {note.failed_attempt}
                </p>
              </section>
            )}

            <section id="sec-fixed" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  How We Fixed It
                </h2>
                {sortedQuotes[hasFailed ? 2 : 1]?.start_ms > 0 && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[hasFailed ? 2 : 1].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    {msToMmss(sortedQuotes[hasFailed ? 2 : 1].start_ms)}
                  </button>
                )}
              </div>
              {sortedQuotes[hasFailed ? 2 : 1] && (
                <div className="mb-5">
                  <QuoteBlock
                    item={sortedQuotes[hasFailed ? 2 : 1]}
                    fallbackSourceName={note.source_name}
                    onJump={handleJump}
                  />
                </div>
              )}
              <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.fix}</p>
            </section>

            {hasLesson && (
              <section id="sec-lesson" className="scroll-mt-24 py-10">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                    Lesson
                  </h2>
                  {sortedQuotes[3]?.start_ms > 0 && (
                    <button
                      type="button"
                      onClick={() => handleJump(sortedQuotes[3].start_ms)}
                      className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                    >
                      {msToMmss(sortedQuotes[3].start_ms)}
                    </button>
                  )}
                </div>
                {sortedQuotes[3] && (
                  <div className="mb-5">
                    <QuoteBlock
                      item={sortedQuotes[3]}
                      fallbackSourceName={note.source_name}
                      onJump={handleJump}
                    />
                  </div>
                )}
                <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.lesson}</p>
              </section>
            )}

            {/* Never silently drop quotes past the mapped section slots (e.g. when hasFailed is false). */}
            {(() => {
              const usedIndices = new Set<number>([0, 1]);
              if (hasFailed) usedIndices.add(2);
              if (hasLesson) usedIndices.add(3);
              const overflowQuotes = sortedQuotes.filter((_, idx) => !usedIndices.has(idx));
              if (overflowQuotes.length === 0) return null;
              return (
                <section id="sec-more-quotes" className="scroll-mt-24 py-10">
                  <h2 className="mb-5 font-mono text-xs uppercase tracking-[0.08em] text-ink">
                    More from the source
                  </h2>
                  <div className="space-y-6">
                    {overflowQuotes.map((item, idx) => (
                      <QuoteBlock
                        key={`${item.start_ms}-${idx}`}
                        item={item}
                        fallbackSourceName={note.source_name}
                        onJump={handleJump}
                      />
                    ))}
                  </div>
                </section>
              );
            })()}
          </div>

          <div ref={endSentinelRef} className="h-px w-full" aria-hidden="true" />

          {/* Inline Guide diagram when a note carries a matching diagram_key */}
          {note.diagram_key &&
            GUIDE_TOPICS.some((t) => t.slug === note.diagram_key) && (
              <section className="border-t border-hairline pt-10 pb-12">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                    Craft Diagram
                  </h2>
                  <Link
                    href={`/guide/${note.diagram_key}`}
                    className="font-mono text-xs uppercase tracking-[0.06em] text-muted underline decoration-hairline underline-offset-4 hover:text-ink"
                  >
                    Open in Guide →
                  </Link>
                </div>
                <GuideDiagramBySlug slug={note.diagram_key as GuideSlug} />
              </section>
            )}

          {/* Accepted corrections & updates transparency log */}
          {correctionsQuery.data && correctionsQuery.data.length > 0 && (
            <section className="border-t border-hairline pt-8 pb-8">
              <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                Corrections &amp; updates
              </h2>
              <ul className="space-y-2 text-sm text-muted">
                {correctionsQuery.data.map((corr) => (
                  <li key={corr.id}>
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink">
                      {formatMonthYear(corr.resolved_at)}:
                    </span>{" "}
                    {corr.curator_note}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Go deeper cross-link into the beginner Guide */}
          {(() => {
            const guideTopic = GUIDE_TOPICS.find((t) => t.department === note.department);
            if (!guideTopic) return null;
            return (
              <section className="border-t border-hairline py-6">
                <Link
                  href={`/guide/${guideTopic.slug}`}
                  className="group flex flex-wrap items-baseline justify-between gap-2"
                >
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                      Go deeper in the Guide
                    </span>
                    <p className="font-display text-xl text-ink group-hover:text-accent">
                      {guideTopic.label}: {guideTopic.title}
                    </p>
                  </div>
                  <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink group-hover:text-accent">
                    Open topic →
                  </span>
                </Link>
              </section>
            );
          })()}

          {/* Interactive Before / After Split-Frame Slider */}
          {beforeMedia && afterMedia && (
            <section className="border-t border-hairline pt-10 pb-12">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  Before / After Frame Comparison
                </h2>
                <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted">
                  Drag or use arrow keys
                </span>
              </div>

              <BeforeAfterSlider
                beforeLabel="Before"
                afterLabel="After"
                ariaLabel={`Compare before and after frames for ${note.title}`}
                caption={[beforeMedia.caption, afterMedia.caption]
                  .filter(Boolean)
                  .join(" → ")}
                beforeContent={
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveMediaUrl(beforeMedia.storage_key, beforeMedia.preview_url)}
                    alt={beforeMedia.caption || "Before frame"}
                    className="block h-full w-full object-cover"
                  />
                }
                afterContent={
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolveMediaUrl(afterMedia.storage_key, afterMedia.preview_url)}
                    alt={afterMedia.caption || "After frame"}
                    className="block h-full w-full object-cover"
                  />
                }
              />
            </section>
          )}

          {/* Behind-the-scenes photos & short clips strip */}
          {galleryMedia.length > 0 && (
            <section className="border-t border-hairline pt-10 pb-12">
              <h2 className="mb-5 font-mono text-xs uppercase tracking-[0.08em] text-ink">
                Behind the Scenes &amp; Clips
              </h2>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {galleryMedia.map((item, idx) => {
                  const url = resolveMediaUrl(item.storage_key, item.preview_url);
                  return (
                    <figure
                      key={`${item.storage_key}-${idx}`}
                      className="border border-hairline bg-mat p-2.5"
                    >
                      <div className="relative aspect-[16/9] w-full bg-surface-high">
                        {item.kind === "clip" ? (
                          <video
                            src={url}
                            controls
                            preload="metadata"
                            className="block h-full w-full object-cover"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={url}
                            alt={item.caption || "Behind the scenes frame"}
                            className="block h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <figcaption className="flex items-baseline justify-between gap-3 pt-2.5 text-sm text-muted">
                        <span>{item.caption || item.kind.toUpperCase()}</span>
                        {item.start_ms != null && (
                          <button
                            type="button"
                            onClick={() => handleJump(item.start_ms!)}
                            className="font-mono text-xs text-accent tabular-nums hover:underline cursor-pointer"
                          >
                            {msToMmss(item.start_ms)}
                          </button>
                        )}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          )}

          {/* Related published scene notes */}
          {related.length > 0 && (
            <section className="border-t border-hairline pt-8">
              <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                Related Scene Notes
              </h2>
              <ul className="divide-y divide-hairline border-t border-b border-hairline">
                {related.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/notes/${encodeURIComponent(item.slug)}`}
                      className="flex flex-col justify-between gap-2 px-2 py-4 transition-colors hover:bg-mat sm:flex-row sm:items-baseline"
                    >
                      <span className="font-display text-xl text-ink">{item.title}</span>
                      <span className="font-mono text-xs uppercase tracking-[0.05em] text-muted shrink-0">
                        {item.film_title}
                        {item.film_year ? ` (${item.film_year})` : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Sticky technical sheet rail */}
        <div className="min-w-0 lg:col-span-4">
          <StickyTechRail note={note} chapters={chapters} readingTime={readingTime} updatedLabel={updatedLabel} />
        </div>
      </div>

      {/* Previous / Next Scene Note hairline footer navigation */}
      {(note.prev_note || note.next_note) && (
        <nav
          aria-label="Adjacent scene notes"
          className="mt-16 grid grid-cols-1 border-t border-b border-hairline sm:grid-cols-2"
        >
          <div className="py-6 sm:border-r sm:border-hairline sm:pr-6">
            {note.prev_note && (
              <Link
                href={`/notes/${encodeURIComponent(note.prev_note.slug)}`}
                className="group block"
              >
                <span className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted group-hover:text-ink">
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  Previous note
                </span>
                <p className="font-display text-lg text-ink group-hover:underline group-hover:decoration-accent group-hover:underline-offset-4">
                  {note.prev_note.title}
                </p>
              </Link>
            )}
          </div>
          <div className="border-t border-hairline py-6 sm:border-t-0 sm:pl-6 sm:text-right">
            {note.next_note && (
              <Link
                href={`/notes/${encodeURIComponent(note.next_note.slug)}`}
                className="group block"
              >
                <span className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted group-hover:text-ink sm:justify-end">
                  Next note
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </span>
                <p className="font-display text-lg text-ink group-hover:underline group-hover:decoration-accent group-hover:underline-offset-4">
                  {note.next_note.title}
                </p>
              </Link>
            )}
          </div>
        </nav>
      )}
      </div>
    </article>
  );
}
