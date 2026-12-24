"use client";

import * as React from "react";
import { motion } from "motion/react";

import { cn } from "@/lib/utils";

export type BrowseViewMode = "editorial" | "list" | "contact";

interface ViewToggleProps {
  value: BrowseViewMode;
  onChange: (value: BrowseViewMode) => void;
}

const VIEWS: Array<{ value: BrowseViewMode; label: string }> = [
  { value: "editorial", label: "Editorial" },
  { value: "list", label: "List" },
  { value: "contact", label: "Contact Sheet" },
];

export function ViewToggle({ value, onChange }: ViewToggleProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0"
      role="group"
      aria-label="Layout view"
    >
      <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted">
        View:
      </span>
      {VIEWS.map((view) => {
        const isActive = value === view.value;
        return (
          <button
            key={view.value}
            type="button"
            onClick={() => onChange(view.value)}
            aria-pressed={isActive}
            className={cn(
              "relative min-h-8 pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors whitespace-nowrap cursor-pointer",
              isActive ? "text-accent" : "text-muted hover:text-ink"
            )}
          >
            {view.label}
            {isActive && (
              <motion.span
                layoutId="view-active-rule"
                className="absolute inset-x-0 bottom-0 h-[1px] bg-accent"
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
