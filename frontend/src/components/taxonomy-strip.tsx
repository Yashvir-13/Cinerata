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
  hasActiveFilters: boolean;
  onSelectDepartment: (dept: Department | "") => void;
  onSelectBudget: (tier: BudgetTier | "") => void;
  onClearTag: () => void;
  onClearAll: () => void;
}

const BUDGET_OPTIONS: BudgetTier[] = ["no_budget", "low", "indie", "studio"];

export function TaxonomyStrip({
  availableDepartments,
  activeDepartment,
  activeBudget,
  activeTag,
  hasActiveFilters,
  onSelectDepartment,
  onSelectBudget,
  onClearTag,
  onClearAll,
}: TaxonomyStripProps) {
  return (
    <div
      className="flex flex-col gap-3"
      role="group"
      aria-label="Filter scene notes"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Dept
        </span>
        <button
          type="button"
          onClick={() => onSelectDepartment("")}
          aria-pressed={activeDepartment === ""}
          className={cn(
            "relative min-h-8 pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
            activeDepartment === "" ? "text-ink" : "text-muted hover:text-ink"
          )}
        >
          All
          {activeDepartment === "" && (
            <motion.span
              layoutId="dept-active-rule"
              className="absolute inset-x-0 bottom-0 h-[1.5px] bg-accent"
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
                isActive ? "text-ink" : "text-muted hover:text-ink"
              )}
            >
              {formatDepartment(dept)}
              {isActive && (
                <motion.span
                  layoutId="dept-active-rule"
                  className="absolute inset-x-0 bottom-0 h-[1.5px] bg-accent"
                  transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          Budget
        </span>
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

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearAll}
            className="ml-auto font-mono text-xs uppercase tracking-[0.08em] text-muted underline decoration-hairline underline-offset-4 hover:text-accent cursor-pointer"
          >
            Clear all
          </button>
        )}
      </div>
    </div>
  );
}
