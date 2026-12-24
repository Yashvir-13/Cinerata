"use client";

import * as React from "react";
import { X } from "lucide-react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onClear: () => void;
  isSearching?: boolean;
}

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
        className="flex flex-col border border-ink bg-surface-bright dark:border-hairline dark:bg-mat sm:flex-row sm:items-stretch"
      >
        <label
          htmlFor={inputId}
          className="flex items-center px-4 pt-2.5 pb-0 font-mono text-xs uppercase tracking-[0.08em] text-muted sm:py-0 sm:pr-3 select-none"
        >
          Search
        </label>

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
          placeholder='Search a problem, e.g. "dialogue echoes in an empty room"'
          className="min-h-12 flex-1 bg-transparent px-4 py-2.5 font-sans text-[0.9375rem] text-ink placeholder:text-muted focus:outline-none sm:px-2"
        />

        <div className="flex border-t border-hairline sm:border-t-0">
          {value.trim().length > 0 && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              className="inline-flex min-h-11 items-center gap-1.5 border-r border-hairline px-4 font-mono text-xs uppercase tracking-[0.06em] text-muted transition-colors hover:text-ink sm:border-l sm:border-r-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
          <button
            type="submit"
            className="min-h-11 flex-1 bg-ink px-6 font-mono text-xs uppercase tracking-[0.08em] text-bg transition-colors duration-150 hover:bg-accent hover:text-on-accent dark:bg-accent dark:text-on-accent dark:hover:opacity-90 sm:flex-none cursor-pointer"
          >
            {isSearching ? "Searching..." : "Search"}
          </button>
        </div>
      </form>
    </search>
  );
}
