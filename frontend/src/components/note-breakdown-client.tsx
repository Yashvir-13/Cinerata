"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check } from "lucide-react";

import { BeforeAfterSlider } from "./before-after-slider";
import { NoteDetailSkeleton } from "./skeletons";
import { StickyTechRail } from "./sticky-tech-rail";
import { VideoEmbed } from "./video-embed";
import { Button } from "./ui/button";
import { api, ApiError } from "@/lib/api";
import {
  formatDepartment,
  formatIndexNumber,
  msToMmss,
  resolveMediaUrl,
  safeViewTransitionName,
} from "@/lib/format";
import type { NoteDetail, NoteSummary, QuoteItem } from "@/lib/types";

function QuoteBlock({
  item,
  onJump,
}: {
  item: QuoteItem;
  onJump: (ms: number) => void;
}) {
  return (
    <blockquote
      className={
        item.verified
          ? "border-l-2 border-accent py-1 pl-5"
          : "border-l-2 border-check py-1 pl-5"
      }
    >
      <p className="mb-2.5 font-display text-[1.25rem] italic leading-[1.5] text-ink">
        &ldquo;{item.quote}&rdquo;
      </p>
      <footer className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-[0.06em] text-muted tabular-nums">
        {item.start_ms > 0 && (
          <button
            type="button"
            onClick={() => onJump(item.start_ms)}
            className="text-accent underline decoration-accent underline-offset-4 hover:opacity-80 cursor-pointer"
          >
            [{msToMmss(item.start_ms)}]
          </button>
        )}
        {item.verified ? (
          <span className="inline-flex items-center gap-1 bg-verified-bg px-1.5 py-0.5 text-[11px] text-verified-ink">
            <Check className="h-3 w-3" aria-hidden="true" />
            Verified in source
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 bg-check-bg px-1.5 py-0.5 text-[11px] text-check-ink">
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            Needs check
          </span>
        )}
      </footer>
    </blockquote>
  );
}

export function NoteBreakdownClient({ slug }: { slug: string }) {
  const [note, setNote] = React.useState<NoteDetail | null>(null);
  const [related, setRelated] = React.useState<NoteSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [notFound, setNotFound] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [seekMs, setSeekMs] = React.useState<number | null>(null);
  const [seekCounter, setSeekCounter] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(null);

    api
      .getNoteBySlug(slug, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setNote(detail);
        return api
          .listNotes({ department: detail.department, limit: 6 }, controller.signal)
          .then((list) => {
            if (controller.signal.aborted) return;
            setRelated(list.filter((item) => item.slug !== detail.slug).slice(0, 3));
          })
          .catch(() => {
            // Related notes are helpful context, not required to render the breakdown.
          });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load this scene note right now."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [slug]);

  const handleJump = (ms: number) => {
    setSeekMs(ms);
    setSeekCounter((count) => count + 1);
  };

  const sortedQuotes = React.useMemo(
    () => (note ? [...note.quotes].sort((a, b) => a.start_ms - b.start_ms) : []),
    [note]
  );

  // Memoized so StickyTechRail keeps one IntersectionObserver instance across seeks.
  const chapters = React.useMemo(
    () => [
      { id: "sec-problem", label: "01 / PROBLEM", startMs: sortedQuotes[0]?.start_ms || null },
      { id: "sec-failed", label: "02 / WHAT FAILED", startMs: sortedQuotes[1]?.start_ms || null },
      { id: "sec-fixed", label: "03 / HOW WE FIXED IT", startMs: sortedQuotes[2]?.start_ms || null },
      { id: "sec-lesson", label: "04 / LESSON", startMs: sortedQuotes[3]?.start_ms || null },
    ],
    [sortedQuotes]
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
  const posterUrl = coverMedia
    ? resolveMediaUrl(coverMedia.storage_key, coverMedia.preview_url)
    : note.poster_url ?? null;
  const galleryMedia = note.media.filter((item) => item.kind === "bts" || item.kind === "clip");
  const hasVideoTimestamps = sortedQuotes.some((q) => q.start_ms > 0);
  const embedUrl = note.source_embed_url || note.source_url;

  const filmLine = `${note.film_title}${note.film_year ? ` (${note.film_year})` : ""}`;
  const titleVt = safeViewTransitionName("note-title", note.slug);

  return (
    <article className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      {/* Breadcrumb & title masthead */}
      <header className="border-b border-hairline pb-8">
        <div className="mb-4 flex flex-wrap items-center gap-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted tabular-nums">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            href={`/?department=${encodeURIComponent(note.department)}`}
            className="text-accent hover:opacity-80"
          >
            {formatDepartment(note.department)}
          </Link>
          <span aria-hidden="true">/</span>
          <span>{filmLine}</span>
        </div>

        <h1
          tabIndex={-1}
          style={{ viewTransitionName: titleVt }}
          className="mb-4 max-w-[28ch] font-display text-[clamp(2rem,4vw,3.35rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink text-balance outline-none w-fit"
        >
          {note.title}
        </h1>
      </header>

      {/* Asymmetric 2-column reading layout */}
      <div className="grid grid-cols-12 items-start gap-10 pt-10 lg:gap-12">
        <div className="col-span-12 lg:col-span-8">
          <VideoEmbed
            sourceUrl={embedUrl}
            filmTitle={note.film_title}
            posterUrl={posterUrl}
            posterAlt={coverMedia?.caption || `${note.film_title} still`}
            seekMs={seekMs}
            seekCounter={seekCounter}
          />

          {/* Jump-to-quote timestamp strip (only shown when real video timestamps exist) */}
          {hasVideoTimestamps && (
            <div className="flex flex-wrap items-center gap-2.5 border-b border-hairline py-6">
              <span className="mr-1 font-mono text-xs uppercase tracking-[0.06em] text-muted">
                Jump to quote:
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
                          ? "border border-accent bg-accent px-2.5 py-1 font-mono text-xs text-on-accent tabular-nums cursor-pointer"
                          : "border border-hairline bg-mat px-2.5 py-1 font-mono text-xs text-ink transition-colors hover:border-ink tabular-nums cursor-pointer"
                      }
                    >
                      [{msToMmss(q.start_ms)}]
                    </button>
                  );
                })}
            </div>
          )}

          {/* 4-part structured breakdown (65ch reading measure) */}
          <div className="max-w-[65ch] divide-y divide-hairline">
            <section id="sec-problem" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-accent">
                  01 / Problem
                </h2>
                {sortedQuotes[0]?.start_ms > 0 && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[0].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    [{msToMmss(sortedQuotes[0].start_ms)}]
                  </button>
                )}
              </div>
              <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.problem}</p>
              {sortedQuotes[0] && (
                <div className="mt-6">
                  <QuoteBlock item={sortedQuotes[0]} onJump={handleJump} />
                </div>
              )}
            </section>

            <section id="sec-failed" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  02 / What Failed
                </h2>
                {sortedQuotes[1] && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[1].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    [{msToMmss(sortedQuotes[1].start_ms)}]
                  </button>
                )}
              </div>
              <p className="text-[1.0625rem] leading-[1.7] text-ink">
                {note.failed_attempt}
              </p>
              {sortedQuotes[1] && (
                <div className="mt-6">
                  <QuoteBlock item={sortedQuotes[1]} onJump={handleJump} />
                </div>
              )}
            </section>

            <section id="sec-fixed" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  03 / How We Fixed It
                </h2>
                {sortedQuotes[2] && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[2].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    [{msToMmss(sortedQuotes[2].start_ms)}]
                  </button>
                )}
              </div>
              <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.fix}</p>
              {sortedQuotes[2] && (
                <div className="mt-6">
                  <QuoteBlock item={sortedQuotes[2]} onJump={handleJump} />
                </div>
              )}
            </section>

            <section id="sec-lesson" className="scroll-mt-24 py-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  04 / Lesson
                </h2>
                {sortedQuotes[3] && (
                  <button
                    type="button"
                    onClick={() => handleJump(sortedQuotes[3].start_ms)}
                    className="font-mono text-xs text-muted hover:text-ink tabular-nums cursor-pointer"
                  >
                    [{msToMmss(sortedQuotes[3].start_ms)}]
                  </button>
                )}
              </div>
              <p className="text-[1.0625rem] leading-[1.7] text-ink">{note.lesson}</p>
              {sortedQuotes.slice(3).length > 0 && (
                <div className="mt-6 space-y-5">
                  {sortedQuotes.slice(3).map((q, idx) => (
                    <QuoteBlock key={`${q.start_ms}-${idx}`} item={q} onJump={handleJump} />
                  ))}
                </div>
              )}
            </section>
          </div>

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
                {related.map((item, idx) => (
                  <li key={item.id}>
                    <Link
                      href={`/notes/${encodeURIComponent(item.slug)}`}
                      className="flex flex-col justify-between gap-2 px-2 py-4 transition-colors hover:bg-mat sm:flex-row sm:items-baseline"
                    >
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-xs text-accent tabular-nums">
                          {formatIndexNumber(idx)}
                        </span>
                        <span className="font-display text-xl text-ink">{item.title}</span>
                      </div>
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
        <div className="col-span-12 lg:col-span-4">
          <StickyTechRail note={note} chapters={chapters} />
        </div>
      </div>
    </article>
  );
}
