"use client";

import * as React from "react";
import { MoveHorizontal } from "lucide-react";

interface BeforeAfterSliderProps {
  beforeContent: React.ReactNode;
  afterContent: React.ReactNode;
  beforeLabel?: string;
  afterLabel?: string;
  caption?: string;
  ariaLabel?: string;
  initialPosition?: number;
}

const MIN_POS = 5;
const MAX_POS = 95;

export function BeforeAfterSlider({
  beforeContent,
  afterContent,
  beforeLabel = "BEFORE",
  afterLabel = "AFTER",
  caption,
  ariaLabel = "Before and after frame comparison",
  initialPosition = 50,
}: BeforeAfterSliderProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const draggingRef = React.useRef(false);
  const [position, setPosition] = React.useState(
    Math.min(MAX_POS, Math.max(MIN_POS, initialPosition))
  );

  const updateFromClientX = React.useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const rawPct = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(MAX_POS, Math.max(MIN_POS, Math.round(rawPct)));
    setPosition(clamped);
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClientX(event.clientX);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientX(event.clientX);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 5;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      setPosition((prev) => Math.max(MIN_POS, prev - step));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      setPosition((prev) => Math.min(MAX_POS, prev + step));
    } else if (event.key === "Home") {
      event.preventDefault();
      setPosition(MIN_POS);
    } else if (event.key === "End") {
      event.preventDefault();
      setPosition(MAX_POS);
    }
  };

  return (
    <figure className="border border-hairline bg-mat p-2 sm:p-3">
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={MIN_POS}
        aria-valuemax={MAX_POS}
        aria-valuenow={position}
        aria-valuetext={`${position}% before frame visible`}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        // Scope touch-action to vertical pan so mobile users can still scroll past the slider.
        style={{ touchAction: "pan-y" }}
        className="relative aspect-[16/9] w-full cursor-ew-resize overflow-hidden bg-surface-high select-none"
      >
        {/* After layer fills the full frame underneath */}
        <div className="absolute inset-0 h-full w-full">{afterContent}</div>

        {/* Before layer clipped using clip-path to avoid image squeezing during drags */}
        <div
          className="absolute inset-0 h-full w-full"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {beforeContent}
        </div>

        {/* Corner mono labels */}
        <span className="pointer-events-none absolute top-3 left-3 bg-ink px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-bg">
          {beforeLabel}
        </span>
        <span className="pointer-events-none absolute top-3 right-3 bg-accent px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-on-accent">
          {afterLabel}
        </span>

        {/* Split rule and draggable handle */}
        <div
          className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-accent"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center bg-accent text-on-accent">
            <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
          </div>
        </div>
      </div>

      {caption && (
        <figcaption className="pt-3 text-sm leading-relaxed text-muted">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
