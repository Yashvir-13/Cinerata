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
              href="/films"
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Films
            </Link>
            <Link
              href="/people"
              className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink"
            >
              Crew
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
              className="inline-flex shrink-0 items-center border border-hairline bg-mat px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.12em] text-[#01b4e4] hover:border-ink"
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
