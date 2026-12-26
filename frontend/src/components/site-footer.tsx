import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="overflow-x-clip border-t border-hairline bg-bg py-10">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-5 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1 lg:flex-row lg:items-baseline lg:gap-5">
            <span className="font-display text-lg font-medium text-ink">Cinerata</span>
            <p className="text-sm text-muted">
              Production notes from real sets, linked to original sources.
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2 md:flex-nowrap shrink-0">
            <Link
              href="/"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Browse
            </Link>
            <Link
              href="/films"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Films
            </Link>
            <Link
              href="/people"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Crew
            </Link>
            <Link
              href="/submit"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Submit
            </Link>
            <Link
              href="/guide"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Guide
            </Link>
            <Link
              href="/guide/standards"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Standards
            </Link>
            <a
              href="/feed.xml"
              className="whitespace-nowrap font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              RSS
            </a>
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-hairline pt-5 text-xs text-muted lg:flex-row lg:items-center lg:justify-between">
          <p>
            Every quote and timestamp is checked against the original interview, audio, or transcript before publishing.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
            <a
              href="https://www.themoviedb.org"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="The Movie Database (TMDB)"
              className="inline-flex shrink-0 items-center font-mono text-[10px] font-semibold tracking-[0.14em] text-[#01b4e4] hover:opacity-80"
            >
              TMDB
            </a>
            <p>
              This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
