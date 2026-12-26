"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { ArrowRight, BookOpen, Film, Search, Users, X } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { api } from "@/lib/api";
import { GUIDE_TOPICS } from "@/data/guide-topics";
import { formatBudgetTier, formatCreditRole, formatDepartment, formatInitials } from "@/lib/format";
import type { FilmDirectoryItem, PersonDirectoryItem, SearchResultItem } from "@/lib/types";

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GlobalSearchDialog({ open, onOpenChange }: GlobalSearchDialogProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [noteResults, setNoteResults] = React.useState<SearchResultItem[]>([]);
  const [films, setFilms] = React.useState<FilmDirectoryItem[]>([]);
  const [people, setPeople] = React.useState<PersonDirectoryItem[]>([]);
  const [loading, setLoading] = React.useState(false);

  // Global ⌘K / Ctrl+K shortcut — never hijack typing inside inputs or editable elements.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  // Load directory caches lazily when the dialog first opens.
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      films.length === 0 ? api.listFilms().catch(() => []) : Promise.resolve(films),
      people.length === 0 ? api.listPeople().catch(() => []) : Promise.resolve(people),
    ]).then(([filmRows, personRows]) => {
      if (cancelled) return;
      if (films.length === 0) setFilms(filmRows);
      if (people.length === 0) setPeople(personRows);
    });
    return () => {
      cancelled = true;
    };
  }, [open, films, people]);

  // Debounced hybrid backend search for Scene Notes.
  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setNoteResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.searchNotes({ q: trimmed, limit: 6 }, controller.signal);
        if (!controller.signal.aborted) {
          setNoteResults(res.results);
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setNoteResults([]);
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const trimmed = query.trim().toLowerCase();

  const matchingFilms = React.useMemo(() => {
    if (!trimmed) return films.slice(0, 4);
    return films
      .filter((film) => film.title.toLowerCase().includes(trimmed))
      .slice(0, 5);
  }, [films, trimmed]);

  const matchingPeople = React.useMemo(() => {
    if (!trimmed) return people.slice(0, 4);
    return people
      .filter(
        (person) =>
          person.name.toLowerCase().includes(trimmed) ||
          formatCreditRole(person.primary_role).toLowerCase().includes(trimmed)
      )
      .slice(0, 5);
  }, [people, trimmed]);

  const navigate = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  const matchingGuide = React.useMemo(() => {
    if (!trimmed) return [];
    return GUIDE_TOPICS.filter(
      (topic) =>
        topic.title.toLowerCase().includes(trimmed) ||
        topic.label.toLowerCase().includes(trimmed) ||
        topic.summary.toLowerCase().includes(trimmed) ||
        topic.glossary.some((g) => g.term.toLowerCase().includes(trimmed))
    ).slice(0, 4);
  }, [trimmed]);

  const hasAnyMatches =
    noteResults.length > 0 ||
    matchingFilms.length > 0 ||
    matchingPeople.length > 0 ||
    matchingGuide.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideClose
        className="top-[12vh] w-[min(100%-2rem,42rem)] translate-y-0 border-ink bg-surface-bright p-0"
      >
        <DialogTitle className="sr-only">Search Cinerata</DialogTitle>
        <DialogDescription className="sr-only">
          Search verified Scene Notes, films, and crew credits.
        </DialogDescription>

        <Command shouldFilter={false} className="flex flex-col bg-surface-bright text-ink">
          <div className="flex items-center gap-3 border-b border-hairline px-4 py-3.5 focus-within:border-ink">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search notes, films, or crew..."
              className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="text-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <kbd className="hidden border border-hairline bg-mat px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted sm:inline-block">
              Esc
            </kbd>
          </div>

          <Command.List className="max-h-[60vh] overflow-y-auto divide-y divide-hairline">
            {loading && (
              <div className="px-4 py-5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
                Searching notes…
              </div>
            )}

            {!loading && trimmed && !hasAnyMatches && (
              <div className="px-6 py-10 text-center">
                <p className="font-display text-xl text-ink">No matching scene notes yet.</p>
                <p className="mt-2 text-sm text-muted">
                  Try another term, or share a real source interview for this topic.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/submit")}
                  className="mt-5 inline-flex items-center gap-2 bg-ink px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-bg transition-colors hover:bg-accent hover:text-on-accent cursor-pointer"
                >
                  Submit this question
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {noteResults.length > 0 && (
              <Command.Group
                heading="Notes"
                className="[&_[cmdk-group-heading]]:bg-mat [&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted"
              >
                {noteResults.map((note) => (
                  <Command.Item
                    key={note.scene_note_id}
                    value={`note-${note.slug}`}
                    onSelect={() => navigate(`/notes/${note.slug}`)}
                    className="flex cursor-pointer items-center justify-between gap-4 border-t border-hairline px-4 py-3 text-left transition-colors data-[selected=true]:bg-mat"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-base text-ink">{note.title}</p>
                      <p className="mt-0.5 truncate font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
                        {note.film_title}
                        {note.film_year ? ` (${note.film_year})` : ""} ·{" "}
                        {formatDepartment(note.department)}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {matchingFilms.length > 0 && (
              <Command.Group
                heading="Films"
                className="[&_[cmdk-group-heading]]:bg-mat [&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted"
              >
                {matchingFilms.map((film) => (
                  <Command.Item
                    key={film.id}
                    value={`film-${film.id}`}
                    onSelect={() => navigate(`/films/${film.id}`)}
                    className="flex cursor-pointer items-center justify-between gap-4 border-t border-hairline px-4 py-2.5 text-left transition-colors data-[selected=true]:bg-mat"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Film className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span className="truncate text-sm font-medium text-ink">
                        {film.title}
                        {film.year ? ` (${film.year})` : ""}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
                      {formatBudgetTier(film.budget_tier)} · {film.note_count}{" "}
                      {film.note_count === 1 ? "note" : "notes"}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {matchingPeople.length > 0 && (
              <Command.Group
                heading="Crew"
                className="[&_[cmdk-group-heading]]:bg-mat [&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted"
              >
                {matchingPeople.map((person) => (
                  <Command.Item
                    key={person.id}
                    value={`person-${person.id}`}
                    onSelect={() => navigate(`/people/${person.id}`)}
                    className="flex cursor-pointer items-center justify-between gap-4 border-t border-hairline px-4 py-2.5 text-left transition-colors data-[selected=true]:bg-mat"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-hairline bg-mat font-display text-xs text-ink">
                        {formatInitials(person.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{person.name}</p>
                        <p className="truncate font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          {formatCreditRole(person.primary_role)}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
                      {person.note_count} {person.note_count === 1 ? "note" : "notes"}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {matchingGuide.length > 0 && (
              <Command.Group
                heading="Guide"
                className="[&_[cmdk-group-heading]]:bg-mat [&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-muted"
              >
                {matchingGuide.map((topic) => (
                  <Command.Item
                    key={topic.slug}
                    value={`guide-${topic.slug}`}
                    onSelect={() => navigate(`/guide/${topic.slug}`)}
                    className="flex cursor-pointer items-center justify-between gap-4 border-t border-hairline px-4 py-2.5 text-left transition-colors data-[selected=true]:bg-mat"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {topic.label}: {topic.title}
                        </p>
                        <p className="truncate text-xs text-muted">{topic.summary}</p>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-mat px-4 py-2.5 text-xs text-muted">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigate("/films")}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] hover:text-ink cursor-pointer"
              >
                <Film className="h-3 w-3" aria-hidden="true" />
                All Films
              </button>
              <button
                type="button"
                onClick={() => navigate("/people")}
                className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] hover:text-ink cursor-pointer"
              >
                <Users className="h-3 w-3" aria-hidden="true" />
                All Crew
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigate("/submit")}
              className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink hover:text-accent cursor-pointer"
            >
              Submit a note →
            </button>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
