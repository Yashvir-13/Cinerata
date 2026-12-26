"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { formatCreditRole, formatInitials } from "@/lib/format";
import type { CreditRole, PersonDirectoryItem } from "@/lib/types";
import { cn } from "@/lib/utils";

function PersonAvatar({ name, profileUrl }: { name: string; profileUrl: string | null }) {
  const [broken, setBroken] = React.useState(false);
  if (!profileUrl || broken) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center bg-mat font-display text-xl text-ink">
        {formatInitials(name)}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={profileUrl}
      alt={name}
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-14 w-14 shrink-0 object-cover object-top"
    />
  );
}

export function PeopleDirectoryClient({
  initialPeople,
}: {
  initialPeople?: PersonDirectoryItem[] | null;
}) {
  const [roleFilter, setRoleFilter] = React.useState<CreditRole | "">("");

  const peopleQuery = useQuery({
    queryKey: ["people-directory"],
    queryFn: ({ signal }) => api.listPeople(signal),
    // Never let an empty build-time snapshot suppress live client fetching for 2 minutes.
    initialData: initialPeople && initialPeople.length > 0 ? initialPeople : undefined,
    staleTime: 120_000,
  });

  const availableRoles = React.useMemo(() => {
    const roles = new Set<CreditRole>();
    for (const p of peopleQuery.data ?? []) {
      roles.add(p.primary_role);
    }
    return Array.from(roles).sort();
  }, [peopleQuery.data]);

  const filtered = React.useMemo(() => {
    const rows = peopleQuery.data ?? [];
    return roleFilter ? rows.filter((p) => p.primary_role === roleFilter) : rows;
  }, [peopleQuery.data, roleFilter]);

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      <header className="border-b border-hairline pb-7">
        <div className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          <Link href="/" className="hover:text-ink">
            Browse
          </Link>
          <span aria-hidden="true">/</span>
          <span>Crew</span>
        </div>
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2rem,3.8vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
          >
            Crew
          </h1>
          <p className="font-mono text-xs uppercase tracking-[0.08em] text-muted tabular-nums">
            {filtered.length} credited {filtered.length === 1 ? "person" : "people"}
          </p>
        </div>
      </header>

      {availableRoles.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-4 border-b border-hairline py-4"
          role="group"
          aria-label="Filter crew by role"
        >
          <button
            type="button"
            aria-pressed={roleFilter === ""}
            onClick={() => setRoleFilter("")}
            className={cn(
              "min-h-8 border-b-[1.5px] pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
              roleFilter === ""
                ? "border-accent text-ink"
                : "border-transparent text-muted hover:text-ink"
            )}
          >
            All
          </button>
          {availableRoles.map((role) => {
            const active = roleFilter === role;
            return (
              <button
                key={role}
                type="button"
                aria-pressed={active}
                onClick={() => setRoleFilter(role)}
                className={cn(
                  "min-h-8 border-b-[1.5px] pb-0.5 font-mono text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer",
                  active
                    ? "border-accent text-ink"
                    : "border-transparent text-muted hover:text-ink"
                )}
              >
                {formatCreditRole(role)}
              </button>
            );
          })}
        </div>
      )}

      {peopleQuery.isPending ? (
        <div className="grid grid-cols-1 gap-6 pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="editorial-skeleton h-28 w-full" />
          ))}
        </div>
      ) : peopleQuery.error ? (
        <div className="border-b border-hairline py-16 text-center">
          <p className="mb-3 font-display text-2xl text-ink">Could not load crew right now.</p>
          <button
            type="button"
            onClick={() => void peopleQuery.refetch()}
            className="border border-hairline px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:border-ink cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="border-b border-hairline py-16 text-center">
          <p className="font-display text-2xl text-ink">No matching crew credits yet.</p>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((person) => (
            <Link
              key={person.id}
              href={`/people/${encodeURIComponent(person.id)}`}
              className="group flex flex-col justify-between gap-4 border-b border-hairline pb-6 transition-colors hover:border-ink"
            >
              <div className="flex items-center gap-4">
                <PersonAvatar name={person.name} profileUrl={person.profile_url} />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-xl font-medium text-ink group-hover:text-accent">
                    {person.name}
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                    {formatCreditRole(person.primary_role)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
                <span>
                  {person.film_count} {person.film_count === 1 ? "film" : "films"}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {person.note_count} {person.note_count === 1 ? "note" : "notes"}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
