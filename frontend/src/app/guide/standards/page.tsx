import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Editorial Standards",
  description:
    "How Cinerata sources, checks, labels, and corrects filmmaking Scene Notes.",
};

export default function EditorialStandardsPage() {
  return (
    <article className="mx-auto max-w-[760px] px-5 pt-10 pb-24 sm:px-8">
      <div className="mb-6">
        <Link
          href="/guide"
          className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Guide
        </Link>
      </div>

      <header className="border-b border-hairline pb-7">
        <h1 className="mb-3 font-display text-[clamp(2rem,4vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink">
          Editorial Standards
        </h1>
        <p className="max-w-[58ch] text-[1.02rem] leading-relaxed text-muted">
          Every Scene Note on Cinerata is meant to stay faithful to what real filmmakers said and did on set.
        </p>
      </header>

      <div className="divide-y divide-hairline">
        <section className="py-8">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-accent">
            Sources we accept
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-[0.95rem] leading-relaxed text-ink marker:text-accent">
            <li>Direct interviews with cast or crew (print, video, podcast, or festival Q&amp;A).</li>
            <li>Guild panels and talks (ASC, DGA, ACE, CAS, and similar organizations).</li>
            <li>DVD/Blu-ray audio commentaries and official behind-the-scenes clips where crew speak on camera.</li>
            <li>Production diaries or voice notes recorded by someone who worked on the shoot.</li>
          </ul>
        </section>

        <section className="py-8">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
            Sources we leave out
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-[0.95rem] leading-relaxed text-ink marker:text-muted">
            <li>Third-party YouTube explainer essays summarizing secondhand articles.</li>
            <li>Uncredited social threads, wiki summaries, or rewritten SEO blog posts.</li>
            <li>Invented opinions, guessed camera settings, or synthetic quotes.</li>
          </ul>
        </section>

        <section className="py-8">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
            How quotes and timestamps are checked
          </h2>
          <p className="text-[0.95rem] leading-[1.7] text-ink">
            When captions or a transcript exist, every quoted line is matched word-for-word against the source before review. If captions are unavailable on a video link, Cinerata drafts a short summary without auto-generated quotes — a curator adds verified quotes from the player before publishing.
          </p>
        </section>

        <section className="py-8">
          <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
            Credits &amp; corrections
          </h2>
          <p className="text-[0.95rem] leading-[1.7] text-ink">
            Every note credits the film, crew roles, and original source link. Non-person studios stay credited on film pages, not inside the individual Crew directory. Spotted a wrong quote, timestamp, or credit? Use <strong>Suggest a correction</strong> on any note page — accepted fixes show a plain correction note and updated date.
          </p>
        </section>
      </div>
    </article>
  );
}
