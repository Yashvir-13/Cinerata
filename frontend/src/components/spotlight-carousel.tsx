"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowLeft, ArrowRight } from "lucide-react";

import type { DisplayNoteItem } from "./note-card";
import { formatBudgetTier, formatDepartment } from "@/lib/format";
import { cn } from "@/lib/utils";

interface SpotlightCarouselProps {
  items: DisplayNoteItem[];
}

export function SpotlightCarousel({ items }: SpotlightCarouselProps) {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const sectionRef = React.useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [announcement, setAnnouncement] = React.useState("");
  const lastSettledRef = React.useRef(0);
  const prefersReducedMotion = useReducedMotion();

  // Gentle scroll-linked vertical parallax drift inside the clipped 16:9 frame.
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], [0, 26]);

  const count = items.length;

  const goToSlide = React.useCallback(
    (nextIndex: number) => {
      const track = trackRef.current;
      if (!track || count === 0) return;
      const wrapped = ((nextIndex % count) + count) % count;
      setActiveIndex(wrapped);
      track.scrollTo({
        left: wrapped * track.clientWidth,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [count, prefersReducedMotion]
  );

  // Sync active marker on native scroll (touch swipe / trackpad) via rAF + settle announcer.
  React.useEffect(() => {
    const track = trackRef.current;
    if (!track || count <= 1) return;

    let rafId = 0;
    let settleTimer = 0;

    const handleSettled = () => {
      const width = track.clientWidth || 1;
      const idx = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / width)));
      setActiveIndex(idx);
      if (idx !== lastSettledRef.current) {
        lastSettledRef.current = idx;
        setAnnouncement(`Slide ${idx + 1} of ${count}: ${items[idx]?.title ?? ""}`);
      }
    };

    const supportsScrollEnd = "onscrollend" in track;
    const onScroll = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const width = track.clientWidth || 1;
        const nearest = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / width)));
        setActiveIndex((prev) => (prev === nearest ? prev : nearest));
      });
      if (!supportsScrollEnd) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(handleSettled, 140);
      }
    };

    track.addEventListener("scroll", onScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener("scrollend", handleSettled, { passive: true });
    }

    return () => {
      track.removeEventListener("scroll", onScroll);
      if (supportsScrollEnd) {
        track.removeEventListener("scrollend", handleSettled);
      }
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
    };
  }, [count, items]);

  if (count === 0) return null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToSlide(activeIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goToSlide(activeIndex + 1);
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label="Featured scene notes"
      onKeyDown={handleKeyDown}
      className="border-b border-hairline pb-8"
    >
      {/* Top quiet utility bar with manual Prev/Next + hairline progress ticks */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs uppercase tracking-[0.1em] text-muted">
            Featured Note
          </span>
          {count > 1 && (
            <span className="font-mono text-xs text-muted tabular-nums">
              {activeIndex + 1} / {count}
            </span>
          )}
        </div>

        {count > 1 && (
          <div className="flex items-center gap-3">
            <nav aria-label="Choose a featured slide" className="flex items-center gap-1.5">
              {items.map((slide, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    aria-current={isActive ? "true" : undefined}
                    aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
                    onClick={() => goToSlide(idx)}
                    className="group flex h-6 min-w-6 items-center justify-center px-0.5 cursor-pointer"
                  >
                    {/* Shape + color difference keeps active indicator WCAG 1.4.1 compliant */}
                    <span
                      className={cn(
                        "block transition-all duration-200",
                        isActive
                          ? "h-[3px] w-7 bg-accent"
                          : "h-[2px] w-4 bg-hairline group-hover:bg-ink"
                      )}
                    />
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center border border-hairline bg-surface-bright">
              <button
                type="button"
                aria-label="Previous featured note"
                onClick={() => goToSlide(activeIndex - 1)}
                className="inline-flex h-8 w-8 items-center justify-center border-r border-hairline text-ink transition-colors hover:bg-mat cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next featured note"
                onClick={() => goToSlide(activeIndex + 1)}
                className="inline-flex h-8 w-8 items-center justify-center text-ink transition-colors hover:bg-mat cursor-pointer"
              >
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Scroll-snapping horizontal track (manual only, never auto-advances) */}
      <div ref={trackRef} className="spotlight-track" role="group" aria-label="Featured slides">
        {items.map((slide, idx) => {
          const href = `/notes/${encodeURIComponent(slide.slug)}`;
          const filmLine = `${slide.film_title}${slide.film_year ? ` (${slide.film_year})` : ""}`;
          const deptLabel = formatDepartment(slide.department);
          const budgetLabel = formatBudgetTier(slide.budget_tier);
          const isFirst = idx === 0;

          return (
            <article
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} of ${count}`}
              className="grid grid-cols-12 content-start items-start gap-6 lg:items-center lg:gap-10"
            >
              <div className="col-span-12 lg:col-span-7">
                <Link
                  href={href}
                  className="block border border-hairline bg-mat p-2 sm:p-3"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-surface-high">
                    {slide.cover_url ? (
                      slide.cover_is_poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={slide.cover_url}
                          alt={`${slide.film_title} — ${slide.title}`}
                          loading={isFirst ? "eager" : "lazy"}
                          fetchPriority={isFirst ? "high" : "low"}
                          className="mx-auto block h-full w-auto max-w-full object-contain py-2"
                        />
                      ) : (
                        <motion.img
                          src={slide.cover_url}
                          alt={`${slide.film_title} — ${slide.title}`}
                          loading={isFirst ? "eager" : "lazy"}
                          fetchPriority={isFirst ? "high" : "low"}
                          style={prefersReducedMotion ? undefined : { y: imageY }}
                          className="block h-[108%] w-full -translate-y-[4%] object-cover will-change-transform"
                        />
                      )
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-mono text-xs uppercase tracking-[0.08em] text-muted">
                        {filmLine}
                      </div>
                    )}
                  </div>
                </Link>
              </div>

              <div className="col-span-12 flex flex-col gap-5 pt-1 lg:col-span-5 lg:py-2">
                <div>
                  <div className="meta-bracket mb-5 flex flex-wrap items-center justify-between gap-2 py-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
                    <span className="text-ink">
                      {deptLabel} · {budgetLabel}
                    </span>
                    <span className="truncate">{filmLine}</span>
                  </div>

                  {slide.quote ? (
                    <blockquote className="mb-5">
                      <p className="font-display text-[clamp(1.4rem,2.35vw,2rem)] font-medium leading-[1.24] tracking-[-0.02em] text-ink">
                        &ldquo;{slide.quote}&rdquo;
                      </p>
                      {(slide.quote_speaker || slide.source_name) && (
                        <footer className="mt-3 font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                          {[
                            slide.quote_speaker && slide.quote_speaker_role
                              ? `${slide.quote_speaker}, ${slide.quote_speaker_role}`
                              : slide.quote_speaker,
                            slide.source_name,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </footer>
                      )}
                    </blockquote>
                  ) : (
                    <p className="mb-5 max-w-[46ch] text-base leading-relaxed text-muted">
                      {slide.problem}
                    </p>
                  )}

                  {isFirst ? (
                    <h1 className="font-display text-[clamp(1.2rem,1.8vw,1.5rem)] font-normal leading-snug text-muted">
                      <Link href={href} className="transition-colors hover:text-ink">
                        {slide.title}
                      </Link>
                    </h1>
                  ) : (
                    <h2 className="font-display text-[clamp(1.2rem,1.8vw,1.5rem)] font-normal leading-snug text-muted">
                      <Link href={href} className="transition-colors hover:text-ink">
                        {slide.title}
                      </Link>
                    </h2>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-hairline pt-4">
                  <Link
                    href={href}
                    className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-accent underline-offset-4 transition-colors hover:text-accent"
                  >
                    Read note
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  {slide.source_name && (
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                      {slide.source_name}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Visually hidden polite live region updated only when settled slide changes */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
