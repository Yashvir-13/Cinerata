"use client";

import * as React from "react";
import { ExternalLink, Play } from "lucide-react";

import { isSafeHttpUrl, msToMmss, parseVideoEmbed } from "@/lib/format";

interface VideoEmbedProps {
  sourceUrl?: string | null;
  sourceName?: string | null;
  filmTitle: string;
  backdropUrl?: string | null;
  posterUrl?: string | null;
  posterAlt?: string;
  readingTime?: string;
  updatedLabel?: string;
  seekMs: number | null;
  seekCounter: number;
}

/** Borderless 16:9 video poster facade or clean editorial article source band. */
export function VideoEmbed({
  sourceUrl,
  sourceName,
  filmTitle,
  backdropUrl,
  posterUrl,
  posterAlt,
  readingTime,
  updatedLabel,
  seekMs,
  seekCounter,
}: VideoEmbedProps) {
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const embed = React.useMemo(() => parseVideoEmbed(sourceUrl), [sourceUrl]);
  const [activated, setActivated] = React.useState(false);
  const [scopeGate, setScopeGate] = React.useState(false);

  React.useEffect(() => {
    if (seekCounter > 0 && embed) {
      setActivated(true);
    }
  }, [seekCounter, embed]);

  const iframeSrc = React.useMemo(() => {
    if (!embed) return null;
    const startSec = seekMs != null && seekMs > 0 ? Math.floor(seekMs / 1000) : 0;
    if (embed.provider === "youtube") {
      const startParam = startSec > 0 ? `&start=${startSec}` : "";
      return `https://www.youtube-nocookie.com/embed/${embed.id}?enablejsapi=1&rel=0&modestbranding=1&autoplay=1${startParam}`;
    }
    const timeHash = startSec > 0 ? `#t=${startSec}s` : "";
    return `https://player.vimeo.com/video/${embed.id}?dnt=1&autoplay=1${timeHash}`;
  }, [embed, seekMs]);

  React.useEffect(() => {
    if (!activated || !embed || seekMs == null || seekCounter === 0) return;
    const frameWindow = iframeRef.current?.contentWindow;
    if (!frameWindow) return;
    const seconds = Math.max(0, Math.floor(seekMs / 1000));

    if (embed.provider === "youtube") {
      frameWindow.postMessage(
        JSON.stringify({ event: "command", func: "seekTo", args: [seconds, true] }),
        "https://www.youtube-nocookie.com"
      );
      frameWindow.postMessage(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "https://www.youtube-nocookie.com"
      );
    } else {
      frameWindow.postMessage(
        JSON.stringify({ method: "setCurrentTime", value: seconds }),
        "https://player.vimeo.com"
      );
      frameWindow.postMessage(
        JSON.stringify({ method: "play" }),
        "https://player.vimeo.com"
      );
    }
  }, [activated, embed, seekMs, seekCounter]);

  if (!embed || !iframeSrc) {
    const hasWideImage = Boolean(backdropUrl);
    const cardImage = backdropUrl || posterUrl || null;
    const metaParts = [
      sourceName || "Source Interview",
      readingTime,
      updatedLabel ? `Updated ${updatedLabel}` : null,
    ].filter(Boolean);

    return (
      <div>
        {cardImage && (
          <div className="aspect-[16/9] w-full overflow-hidden bg-mat">
            {hasWideImage ? (
              // Native 16:9 backdrop displayed unaltered and edge-to-edge.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cardImage}
                alt={posterAlt || `${filmTitle} backdrop`}
                fetchPriority="high"
                className="block h-full w-full object-cover"
              />
            ) : (
              // Portrait 2:3 TMDB poster stays completely uncropped.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cardImage}
                alt={posterAlt || `${filmTitle} poster`}
                fetchPriority="high"
                className="mx-auto block h-full w-auto max-w-full object-contain py-3"
              />
            )}
          </div>
        )}

        <div className="flex flex-col justify-between gap-3 border-b border-hairline py-4 sm:flex-row sm:items-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
            {metaParts.join(" · ")}
          </p>
          {isSafeHttpUrl(sourceUrl) && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs uppercase tracking-[0.08em] text-ink underline decoration-[var(--note-accent,var(--accent))] underline-offset-4 transition-opacity hover:opacity-75"
            >
              <span>Read original interview</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    );
  }

  const facadeImage = backdropUrl || posterUrl || null;

  return (
    <div>
      {/* Always matte cinema black underneath so Dark Mode never flashes white */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#09090a]">
        {/* Optional 2.39:1 anamorphic matte bars when visitor flips the film-gate toggle */}
        <div
          aria-hidden="true"
          className={`gate-bar pointer-events-none absolute inset-x-0 top-0 z-10 bg-[#09090a] ${
            scopeGate && !activated ? "h-[12.5%] opacity-100" : "h-0 opacity-0"
          }`}
        />
        <div
          aria-hidden="true"
          className={`gate-bar pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-[#09090a] ${
            scopeGate && !activated ? "h-[12.5%] opacity-100" : "h-0 opacity-0"
          }`}
        />
        {!activated ? (
          <button
            type="button"
            onClick={() => setActivated(true)}
            aria-label={`Play ${filmTitle} video`}
            className="group relative block h-full w-full cursor-pointer text-left"
          >
            {facadeImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={facadeImage}
                alt={posterAlt || `${filmTitle} film frame`}
                fetchPriority="high"
                className="block h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#141416] text-[#9b9890]">
                <span className="font-display text-2xl">{filmTitle}</span>
              </div>
            )}

            <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent transition-colors group-hover:from-black/45" />

            <span className="absolute top-1/2 left-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-[#f3efe8] backdrop-blur-sm transition-all duration-200 group-hover:scale-105 group-hover:bg-[var(--note-accent,var(--accent))] group-hover:text-on-accent">
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            </span>

            <span className="absolute bottom-4 left-5 font-mono text-[11px] uppercase tracking-[0.09em] text-white/85 tabular-nums">
              {sourceName ? `${sourceName} · ` : ""}
              {embed.provider.toUpperCase()} · {filmTitle}
            </span>
          </button>
        ) : (
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            title={`${filmTitle} source video`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="block h-full w-full border-0"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline py-3.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
        <span>
          {seekMs != null && seekMs > 0
            ? `Jumped to ${msToMmss(seekMs)}`
            : [sourceName || embed.provider.toUpperCase(), readingTime, updatedLabel ? `Updated ${updatedLabel}` : null]
                .filter(Boolean)
                .join(" · ")}
        </span>
        <div className="flex items-center gap-4">
          {!activated && (
            <button
              type="button"
              aria-pressed={scopeGate}
              onClick={() => setScopeGate((prev) => !prev)}
              title="Toggle 16:9 / 2.39:1 film gate"
              className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-ink cursor-pointer tabular-nums"
            >
              {scopeGate ? "2.39:1" : "16:9"}
            </button>
          )}
          {isSafeHttpUrl(sourceUrl) && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-ink hover:text-[var(--note-accent,var(--accent))]"
            >
              <span>Open on {embed.provider === "youtube" ? "YouTube" : "Vimeo"}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
