"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ArrowLeft, ArrowRight, Play } from "lucide-react";

import type { DisplayNoteItem } from "./note-card";
import { formatBudgetTier, formatDepartment } from "@/lib/format";
import { cn } from "@/lib/utils";

interface SpotlightCarouselProps {
  items: DisplayNoteItem[];
}

/** Full-bleed edge-to-edge cinema hero with bottom scrim, overlaid serif typography, and cross-fade controls. */
export function SpotlightCarousel({ items }: SpotlightCarouselProps) {
  const sectionRef = React.useRef<HTMLElement | null>(null);
  const pointerStartX = React.useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [scopeGate, setScopeGate] = React.useState(false);
  const prefersReducedMotion = useReducedMotion();

  const count = items.length;
  const active = items[activeIndex] ?? items[0];

  // Subtle vertical parallax drift inside the clipped full-bleed frame.
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  });
  const imageY = useTransform(scrollYProgress, [0, 1], [0, 56]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.75], [1, 0.35]);

  const goToSlide = React.useCallback(
    (nextIndex: number) => {
      if (count === 0) return;
      setActiveIndex(((nextIndex % count) + count) % count);
    },
    [count]
  );

  if (!active || count === 0) return null;

  const href = `/notes/${encodeURIComponent(active.slug)}`;
  const filmLine = `${active.film_title}${active.film_year ? ` (${active.film_year})` : ""}`;
  const deptLabel = formatDepartment(active.department);
  const budgetLabel = formatBudgetTier(active.budget_tier);
  const attribution = [
    active.quote_speaker && active.quote_speaker_role
      ? `${active.quote_speaker}, ${active.quote_speaker_role}`
      : active.quote_speaker,
    active.source_name,
  ]
    .filter(Boolean)
    .join(" · ");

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

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    pointerStartX.current = event.clientX;
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    if (pointerStartX.current == null || count <= 1) return;
    const delta = event.clientX - pointerStartX.current;
    pointerStartX.current = null;
    if (Math.abs(delta) > 56) {
      goToSlide(delta < 0 ? activeIndex + 1 : activeIndex - 1);
    }
  };

  return (
    <section
      id="cinerata-hero"
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label="Featured scene notes"
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="relative h-[78dvh] min-h-[540px] max-h-[820px] w-full overflow-hidden bg-[#0b0b0c] text-[#f3efe8]"
    >
      {/* Full-bleed cross-fading cinema frame */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={active.id}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.035 }}
          animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0"
        >
          {active.cover_url ? (
            active.cover_is_poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={active.cover_url}
                alt={`${active.film_title} — ${active.title}`}
                loading="eager"
                fetchPriority="high"
                className="mx-auto block h-full w-auto max-w-full object-contain py-16"
              />
            ) : (
              <motion.img
                src={active.cover_url}
                alt={`${active.film_title} — ${active.title}`}
                loading="eager"
                fetchPriority="high"
                style={prefersReducedMotion ? undefined : { y: imageY }}
                className="block h-[112%] w-full -translate-y-[4%] object-cover object-[center_30%] will-change-transform"
              />
            )
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#141416] font-mono text-xs uppercase tracking-[0.12em] text-white/40">
              {filmLine}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Subtle concave/inward-curved cinema screen letterboxing (adjacent SVG, never clips text) */}
      <div
        aria-hidden="true"
        className={cn(
          "gate-bar pointer-events-none absolute inset-x-0 top-0 z-10 bg-[#09090a]",
          scopeGate ? "h-12 opacity-100 sm:h-16" : "h-0 opacity-0"
        )}
      />
      <svg
        viewBox="0 0 1440 54"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-[-1px] z-20 h-9 w-full sm:h-12 lg:h-[54px]"
      >
        <path
          d="M0 54 L0 0 Q720 62 1440 0 L1440 54 Z"
          fill="var(--bg)"
        />
      </svg>

      {/* Directional scrims keep ivory copy razor-legible across bright and dark stills */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0b0c]/95 via-[#0b0b0c]/42 to-[#0b0b0c]/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0b0c]/72 via-[#0b0b0c]/20 to-transparent"
      />

      {/* Overlaid editorial block pinned cleanly above the curved cinema gate */}
      <motion.div
        style={prefersReducedMotion ? undefined : { opacity: copyOpacity }}
        className="relative z-10 flex h-full flex-col justify-end"
      >
        <div className="mx-auto w-full max-w-[1440px] px-5 pb-16 sm:px-8 sm:pb-20 lg:px-12 lg:pb-22">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`copy-${active.id}`}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: prefersReducedMotion ? 0.12 : 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-[46rem]"
            >
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.1em] text-white/75 tabular-nums">
                {active.has_video && (
                  <span className="inline-flex items-center gap-1.5 text-[var(--hero-accent)]">
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    Video
                  </span>
                )}
                <span>{deptLabel}</span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span>{budgetLabel}</span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span className="text-white/90">{filmLine}</span>
              </div>

              <h1 className="font-display text-[clamp(2rem,4.6vw,4rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[#f3efe8] text-balance">
                <Link
                  href={href}
                  className="transition-opacity duration-150 hover:opacity-90"
                >
                  {active.title}
                </Link>
              </h1>

              {active.quote ? (
                <p className="mt-4 max-w-[54ch] font-display text-[clamp(1.05rem,1.5vw,1.3rem)] italic leading-[1.45] text-white/82 line-clamp-2">
                  &ldquo;{active.quote}&rdquo;
                </p>
              ) : (
                <p className="mt-4 max-w-[54ch] text-[1rem] leading-[1.55] text-white/78 line-clamp-2">
                  {active.problem}
                </p>
              )}

              {attribution && (
                <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.08em] text-white/60">
                  {attribution}
                </p>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Bottom quiet action & manual slide controls */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-6 border-t border-white/15 pt-5">
            <div className="flex flex-wrap items-center gap-6">
              <Link
                href={href}
                className="group inline-flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.1em] text-[#f3efe8] transition-colors hover:text-[var(--hero-accent)]"
              >
                <span>{active.has_video ? "Watch breakdown" : "Read note"}</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
              <button
                type="button"
                aria-pressed={scopeGate}
                onClick={() => setScopeGate((prev) => !prev)}
                title="Toggle 16:9 / 2.39:1 film gate"
                className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/55 transition-colors hover:text-[#f3efe8] cursor-pointer tabular-nums"
              >
                {scopeGate ? "2.39:1" : "16:9"}
              </button>
            </div>

            {count > 1 && (
              <div className="flex items-center gap-4">
                <nav aria-label="Choose a featured slide" className="flex items-center gap-2">
                  {items.map((slide, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        aria-current={isActive ? "true" : undefined}
                        aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
                        onClick={() => goToSlide(idx)}
                        className="group flex h-6 items-center px-0.5 cursor-pointer"
                      >
                        <span
                          className={cn(
                            "block transition-all duration-200",
                            isActive
                              ? "h-[2px] w-8 bg-[var(--hero-accent)]"
                              : "h-[1.5px] w-4 bg-white/35 group-hover:bg-white/75"
                          )}
                        />
                      </button>
                    );
                  })}
                </nav>

                <span className="font-mono text-[11px] text-white/60 tabular-nums">
                  {activeIndex + 1} / {count}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous featured note"
                    onClick={() => goToSlide(activeIndex - 1)}
                    className="inline-flex h-8 w-8 items-center justify-center text-white/75 transition-colors hover:text-[#f3efe8] cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next featured note"
                    onClick={() => goToSlide(activeIndex + 1)}
                    className="inline-flex h-8 w-8 items-center justify-center text-white/75 transition-colors hover:text-[#f3efe8] cursor-pointer"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      <p className="sr-only" role="status" aria-live="polite">
        Slide {activeIndex + 1} of {count}: {active.title}
      </p>
    </section>
  );
}
