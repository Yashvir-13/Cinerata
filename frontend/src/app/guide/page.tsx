import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { EditorialImage } from "@/components/editorial-image";
import { GUIDE_TOPICS } from "@/data/guide-topics";

export const metadata = {
  title: "Guide — Filmmaking Basics",
};

export default function GuideHubPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 sm:pt-12 lg:px-12">
      <header className="border-b border-hairline pb-8">
        <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Visual Handbook · 06 Core Crafts
        </div>
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <h1
            tabIndex={-1}
            className="max-w-[18ch] font-display text-[clamp(2.2rem,4.4vw,3.3rem)] font-medium leading-[1.06] tracking-[-0.03em] text-ink outline-none"
          >
            Filmmaking basics, shown plainly.
          </h1>
          <p className="max-w-[44ch] text-[0.9375rem] leading-[1.55] text-muted">
            Six focused pages covering crew roles, visual diagrams, plain glossary terms, and real Scene Notes for each craft.
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-x-10 gap-y-10 pt-10 md:grid-cols-2 lg:grid-cols-3">
        {GUIDE_TOPICS.map((topic) => (
          <article key={topic.slug} className="editorial-entry border-t border-hairline pt-6">
            <Link href={`/guide/${topic.slug}`} className="group flex h-full flex-col justify-between gap-6">
              <div>
                <div className="mb-4 flex items-center justify-between font-mono text-xs uppercase tracking-[0.08em] tabular-nums">
                  <span className="text-accent">[{topic.index}]</span>
                  <span className="text-muted">{topic.label}</span>
                </div>
                <EditorialImage
                  src={topic.coverImage}
                  alt={topic.coverAlt}
                  department={topic.department}
                  className="mb-2 p-1.5"
                />
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.05em] text-muted">
                  {topic.coverCredit}
                </p>
                <h2 className="editorial-title-link mb-3 font-display text-[1.75rem] font-medium leading-[1.15] tracking-[-0.02em] text-ink">
                  {topic.title}
                </h2>
                <p className="text-[0.9375rem] leading-[1.6] text-muted">
                  {topic.summary}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-hairline pt-4 font-mono text-xs uppercase tracking-[0.08em]">
                <span className="text-ink underline decoration-accent underline-offset-4">
                  Open guide
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              </div>
            </Link>
          </article>
        ))}
      </section>

      <p className="mt-12 border-t border-hairline pt-6 text-xs text-muted">
        Guide stills are real frames from Blender Foundation Open Movies under Creative Commons licenses.{" "}
        <a
          href="https://studio.blender.org/films/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
        >
          Visit Blender Studio ↗
        </a>
      </p>
    </div>
  );
}
