"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { GuideDiagramBySlug } from "./guide-diagrams";
import { fromNoteSummary, NoteCard } from "@/components/note-card";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";
import type { GuideTopic } from "@/data/guide-topics";
import type { NoteSummary } from "@/lib/types";

interface TopicLayoutProps {
  topic: GuideTopic;
  prevTopic?: GuideTopic;
  nextTopic?: GuideTopic;
  initialNotes?: NoteSummary[] | null;
}

export function TopicLayout({
  topic,
  prevTopic,
  nextTopic,
  initialNotes,
}: TopicLayoutProps) {
  const notesQuery = useQuery({
    queryKey: queryKeys.notes({ department: topic.department, limit: 4 }),
    queryFn: ({ signal }) =>
      api.listNotes({ department: topic.department, limit: 4 }, signal),
    // Never let an empty build-time snapshot mask live notes.
    initialData: initialNotes && initialNotes.length > 0 ? initialNotes : undefined,
  });

  const notes = notesQuery.data ?? [];

  return (
    <article className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12">
      {/* Breadcrumb & title */}
      <header className="border-b border-hairline pb-8">
        <div className="mb-4 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          <Link href="/guide" className="hover:text-ink">
            Guide
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-accent">{topic.label}</span>
        </div>
        <h1
          tabIndex={-1}
          className="mb-4 max-w-[22ch] font-display text-[clamp(2.2rem,4.5vw,3.5rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink outline-none"
        >
          {topic.title}
        </h1>
        <p className="max-w-[62ch] text-[1.0625rem] leading-[1.65] text-muted">
          {topic.summary}
        </p>
      </header>

      {/* Interactive visual diagram */}
      <section className="border-b border-hairline py-10">
        <h2 className="mb-5 font-mono text-xs uppercase tracking-[0.08em] text-ink">
          Visual Diagram — {topic.diagramTitle}
        </h2>
        <GuideDiagramBySlug slug={topic.slug} />
      </section>

      {/* Plain-English basics + crew roles + glossary */}
      <div className="grid grid-cols-1 gap-10 border-b border-hairline py-12 lg:grid-cols-12">
        <section className="min-w-0 space-y-6 lg:col-span-7">
          <div>
            <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-accent">
              Core Idea
            </h2>
            <p className="max-w-[62ch] text-[1.0625rem] leading-[1.7] text-ink">
              {topic.coreIdea}
            </p>
          </div>

          <div className="border-t border-hairline pt-6">
            <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Practical Habits on Set
            </h2>
            <ul className="max-w-[62ch] list-disc space-y-3 pl-5 text-[0.9375rem] leading-relaxed text-ink marker:text-accent">
              {topic.practicalRules.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ul>
          </div>
        </section>

        <aside className="min-w-0 space-y-8 lg:col-span-5">
          <div className="border border-hairline bg-mat p-5">
            <h2 className="mb-3 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Crew Roles
            </h2>
            <dl className="divide-y divide-hairline">
              {topic.roles.map((role) => (
                <div key={role.title} className="py-3">
                  <dt className="font-medium text-ink">{role.title}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted">
                    {role.responsibility}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="border border-hairline bg-surface-bright p-5">
            <h2 className="mb-3 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Plain Glossary
            </h2>
            <dl className="divide-y divide-hairline">
              {topic.glossary.map((item) => (
                <div key={item.term} className="py-3">
                  <dt className="font-mono text-xs uppercase tracking-[0.06em] text-accent">
                    {item.term}
                  </dt>
                  <dd className="mt-1 text-sm leading-relaxed text-muted">
                    {item.meaning}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>

      {/* Matching real Scene Notes */}
      <section className="border-b border-hairline py-12">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
            {topic.label} Scene Notes
          </h2>
          <Link
            href={`/?department=${encodeURIComponent(topic.department)}`}
            className="font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-accent underline-offset-4 hover:text-accent"
          >
            Browse all {topic.label} notes →
          </Link>
        </div>

        {notesQuery.isPending ? (
          <div className="grid grid-cols-1 gap-x-10 gap-y-10 md:grid-cols-2">
            <div className="editorial-skeleton h-64 w-full" />
            <div className="editorial-skeleton h-64 w-full" />
          </div>
        ) : notes.length === 0 ? (
          <div className="border border-hairline bg-mat p-6">
            <p className="text-sm text-muted">
              No published {topic.label.toLowerCase()} scene notes yet.{" "}
              <Link href="/submit" className="text-ink underline underline-offset-4">
                Submit a real breakdown
              </Link>{" "}
              to add the first one.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-10 gap-y-10 md:grid-cols-2">
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={fromNoteSummary(note)}
                variant="editorial"
              />
            ))}
          </div>
        )}
      </section>

      {/* Previous / Next topic links */}
      <nav
        aria-label="Guide topic navigation"
        className="flex flex-col justify-between gap-4 pt-8 sm:flex-row sm:items-center"
      >
        {prevTopic ? (
          <Link
            href={`/guide/${prevTopic.slug}`}
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{prevTopic.label}</span>
          </Link>
        ) : (
          <Link
            href="/guide"
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>All topics</span>
          </Link>
        )}

        {nextTopic && (
          <Link
            href={`/guide/${nextTopic.slug}`}
            className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-accent underline-offset-4 hover:text-accent sm:ml-auto"
          >
            <span>{nextTopic.label}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </nav>
    </article>
  );
}
