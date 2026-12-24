import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-hairline bg-bg py-10">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5">
            <span className="font-display text-lg font-medium text-ink">Cinerata</span>
            <p className="text-sm text-muted">
              Plain production notes from real sets, linked to original sources.
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-6">
            <Link
              href="/"
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Browse
            </Link>
            <Link
              href="/submit"
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Submit
            </Link>
            <Link
              href="/guide"
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Guide
            </Link>
          </nav>
        </div>

        <div className="flex flex-col gap-2 border-t border-hairline pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            Every quote and timestamp is checked against the original interview, audio, or transcript before publishing.
          </p>
          <p className="shrink-0">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
      </div>
    </footer>
  );
}
