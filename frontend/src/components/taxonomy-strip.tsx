"use client";

import * as React from "react";
import { motion } from "motion/react";

import { formatBudgetTier, formatDepartment } from "@/lib/format";
import type { BudgetTier, Department } from "@/lib/types";
import { cn } from "@/lib/utils";

interface TaxonomyStripProps {
  availableDepartments: Department[];
  activeDepartment: Department | "";
  activeBudget: BudgetTier | "";
  activeTag: string;
  onSelectDepartment: (dept: Department | "") => void;
  onSelectBudget: (tier: BudgetTier | "") => void;
  onClearTag: () => void;
}

const BUDGET_OPTIONS: BudgetTier[] = ["no_budget", "low", "indie", "studio"];

export function TaxonomyStrip({
  availableDepartments,
  activeDepartment,
  activeBudget,
  activeTag,
  onSelectDepartment,
  onSelectBudget,
  onClearTag,
}: TaxonomyStripProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-2.5"
      role="group"
      aria-label="Filter scene notes"
    >
      {/* Always show ALL; only show department tabs that actually have >= 1 published note. */}
      <button
        type="button"
        onClick={() => onSelectDepartment("")}
        aria-pressed={activeDepartment === ""}
        className={cn(
          "relative min-h-8 pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
          activeDepartment === "" ? "text-accent" : "text-muted hover:text-ink"
        )}
      >
        All
        {activeDepartment === "" && (
          <motion.span
            layoutId="dept-active-rule"
            className="absolute inset-x-0 bottom-0 h-[1px] bg-accent"
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          />
        )}
      </button>

      {availableDepartments.map((dept) => {
        const isActive = activeDepartment === dept;
        return (
          <button
            key={dept}
            type="button"
            onClick={() => onSelectDepartment(dept)}
            aria-pressed={isActive}
            className={cn(
              "relative min-h-8 pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
              isActive ? "text-accent" : "text-muted hover:text-ink"
            )}
          >
            {formatDepartment(dept)}
            {isActive && (
              <motion.span
                layoutId="dept-active-rule"
                className="absolute inset-x-0 bottom-0 h-[1px] bg-accent"
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              />
            )}
          </button>
        );
      })}

      {availableDepartments.length > 0 && (
        <span className="hidden text-hairline sm:inline select-none" aria-hidden="true">
          /
        </span>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {BUDGET_OPTIONS.map((tier) => {
          const isActive = activeBudget === tier;
          return (
            <button
              key={tier}
              type="button"
              onClick={() => onSelectBudget(isActive ? "" : tier)}
              aria-pressed={isActive}
              className={cn(
                "min-h-8 border-b pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
                isActive
                  ? "border-ink text-ink"
                  : "border-transparent text-muted hover:text-ink"
              )}
            >
              {formatBudgetTier(tier)}
            </button>
          );
        })}
      </div>

      {activeTag && (
        <button
          type="button"
          onClick={onClearTag}
          className="inline-flex min-h-7 items-center gap-1.5 border border-ink px-2 py-0.5 font-mono text-xs uppercase tracking-[0.06em] text-ink hover:border-accent hover:text-accent cursor-pointer"
          aria-label={`Remove tag filter ${activeTag}`}
        >
          <span>Tag: {activeTag}</span>
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}
