"use client";

import * as React from "react";
import { ChevronsUpDown, Plus } from "lucide-react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { api } from "@/lib/api";
import type { FilmLookupItem, PersonLookupItem } from "@/lib/types";
import { cn } from "@/lib/utils";

interface FilmComboboxProps {
  id?: string;
  valueLabel: string;
  onSelectFilm: (film: FilmLookupItem) => void;
  onAddUnlisted: (title: string) => void;
  className?: string;
}

export function FilmCombobox({
  id,
  valueLabel,
  onSelectFilm,
  onAddUnlisted,
  className,
}: FilmComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [items, setItems] = React.useState<FilmLookupItem[]>([]);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setItems([]);
      setWarning(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setWarning(null);
      api
        .lookupFilms(trimmed, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setItems(res.items);
          setWarning(res.source_warning);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setItems([]);
          setWarning("Could not look up films right now. You can still add an unlisted film.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const trimmedQuery = query.trim();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Search or add film"
          className={cn(
            "flex min-h-11 w-full items-center justify-between gap-2 border border-hairline bg-surface-bright px-3 py-2 text-left text-sm text-ink transition-colors hover:border-outline-strong cursor-pointer",
            !valueLabel && "text-muted",
            className
          )}
        >
          <span className="truncate">{valueLabel || "Search TMDB or local films..."}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Type a film title..."
            aria-label="Film search query"
          />
          <CommandList>
            {loading && (
              <div className="px-3 py-3 font-mono text-xs text-muted">
                Searching films...
              </div>
            )}

            {warning && (
              <div className="border-b border-hairline bg-check-bg px-3 py-2 font-mono text-[11px] text-check-ink">
                {warning}
              </div>
            )}

            {!loading && items.length > 0 && (
              <CommandGroup heading="Matching films">
                {items.map((film, idx) => (
                  <CommandItem
                    key={`${film.source}-${film.id ?? film.tmdb_id ?? idx}`}
                    value={`${film.source}-${film.id ?? film.tmdb_id ?? idx}-${film.title}`}
                    onSelect={() => {
                      onSelectFilm(film);
                      setOpen(false);
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink">{film.title}</div>
                      {film.year && (
                        <div className="font-mono text-[11px] text-muted tabular-nums">
                          {film.year}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 border border-hairline px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                      {film.source === "local" ? "Saved" : "TMDB"}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {!loading && trimmedQuery && items.length === 0 && (
              <CommandEmpty>No matching films found.</CommandEmpty>
            )}

            <CommandGroup heading="Unlisted">
              <CommandItem
                value="__add_unlisted_film__"
                onSelect={() => {
                  onAddUnlisted(trimmedQuery);
                  setOpen(false);
                }}
              >
                <span className="inline-flex items-center gap-2 text-ink">
                  <Plus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>
                    {trimmedQuery
                      ? `Add unlisted film: "${trimmedQuery}"`
                      : "Add unlisted film"}
                  </span>
                </span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

interface PersonComboboxProps {
  id?: string;
  onSelectPerson: (person: PersonLookupItem) => void;
  onAddUnlisted: (name: string) => void;
  placeholder?: string;
}

export function PersonCombobox({
  id,
  onSelectPerson,
  onAddUnlisted,
  placeholder = "Search crew or cast name...",
}: PersonComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [items, setItems] = React.useState<PersonLookupItem[]>([]);
  const [warning, setWarning] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setItems([]);
      setWarning(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setWarning(null);
      api
        .lookupPeople(trimmed, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setItems(res.items);
          setWarning(res.source_warning);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setItems([]);
          setWarning("Could not look up people right now. You can add an unlisted name.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const trimmedQuery = query.trim();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Search or add crew or cast member"
          className="flex min-h-10 w-full items-center justify-between gap-2 border border-hairline bg-surface-bright px-3 py-2 text-left text-sm text-muted transition-colors hover:border-outline-strong hover:text-ink cursor-pointer"
        >
          <span className="truncate">{placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Type a person's name..."
            aria-label="Person search query"
          />
          <CommandList>
            {loading && (
              <div className="px-3 py-3 font-mono text-xs text-muted">
                Searching people...
              </div>
            )}

            {warning && (
              <div className="border-b border-hairline bg-check-bg px-3 py-2 font-mono text-[11px] text-check-ink">
                {warning}
              </div>
            )}

            {!loading && items.length > 0 && (
              <CommandGroup heading="Matching people">
                {items.map((person, idx) => (
                  <CommandItem
                    key={`${person.source}-${person.id ?? person.tmdb_person_id ?? idx}`}
                    value={`${person.source}-${person.id ?? person.tmdb_person_id ?? idx}-${person.name}`}
                    onSelect={() => {
                      onSelectPerson(person);
                      setQuery("");
                      setOpen(false);
                    }}
                  >
                    <span className="truncate font-medium text-ink">{person.name}</span>
                    <span className="shrink-0 border border-hairline px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                      {person.source === "local" ? "Saved" : "TMDB"}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {!loading && trimmedQuery && items.length === 0 && (
              <CommandEmpty>No matching people found.</CommandEmpty>
            )}

            <CommandGroup heading="Unlisted">
              <CommandItem
                value="__add_unlisted_person__"
                onSelect={() => {
                  onAddUnlisted(trimmedQuery);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <span className="inline-flex items-center gap-2 text-ink">
                  <Plus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>
                    {trimmedQuery
                      ? `Add unlisted person: "${trimmedQuery}"`
                      : "Add unlisted person"}
                  </span>
                </span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
