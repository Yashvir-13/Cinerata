"use client";

import * as React from "react";
import { ArrowRight, Search, X } from "lucide-react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onClear: () => void;
  isSearching?: boolean;
}

/** Quiet, borderless underline search bar matching the open cinema-magazine aesthetic. */
export function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  isSearching = false,
}: SearchBarProps) {
  const inputId = React.useId();

  return (
    <search aria-label="Search scene notes">
      <form
        method="GET"
        action="/"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(value);
        }}
        className="flex items-center gap-3 border-b border-outline-strong/35 pb-2 transition-colors focus-within:border-ink"
      >
        <label htmlFor={inputId} className="sr-only">
          Search scene notes
        </label>

        <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        <input
          id={inputId}
          name="q"
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Search a problem on set..."
          className="min-h-11 w-full bg-transparent font-sans text-[1rem] text-ink placeholder:text-muted/80 focus:outline-none"
        />

        {value.trim().length > 0 && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:text-ink cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        )}

        <button
          type="submit"
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:text-accent cursor-pointer whitespace-nowrap"
        >
          <span>{isSearching ? "Searching…" : "Search"}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </search>
  );
}
