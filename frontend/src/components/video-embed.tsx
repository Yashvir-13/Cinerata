"use client";

import * as React from "react";
import { ExternalLink, Play } from "lucide-react";

import { isSafeHttpUrl, msToMmss, parseVideoEmbed } from "@/lib/format";

interface VideoEmbedProps {
  sourceUrl?: string | null;
  filmTitle: string;
  posterUrl?: string | null;
  posterAlt?: string;
  seekMs: number | null;
  seekCounter: number;
}

export function VideoEmbed({
  sourceUrl,
  filmTitle,
  posterUrl,
  posterAlt,
  seekMs,
  seekCounter,
}: VideoEmbedProps) {
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const embed = React.useMemo(() => parseVideoEmbed(sourceUrl), [sourceUrl]);
  const [activated, setActivated] = React.useState(false);

  // Activate the iframe immediately when a user clicks a timestamp jump pill.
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

  // Smooth in-place seeking via postMessage once the iframe is already mounted.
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
    return (
      <div className="border border-hairline bg-mat p-3 sm:p-4">
        <div className="flex flex-col justify-between gap-4 border border-hairline bg-surface-bright p-6 sm:flex-row sm:items-center">
          <div>
            <p className="mb-1 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              Original Source
            </p>
            <p className="font-display text-xl text-ink">{filmTitle}</p>
            <p className="mt-1 text-sm text-muted">
              {sourceUrl
                ? "This source cannot be embedded directly inside the page."
                : "This note was submitted from a transcript or voice recording."}
            </p>
          </div>
          {isSafeHttpUrl(sourceUrl) && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 shrink-0 items-center gap-2 border border-ink px-4 py-2 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-ink hover:text-bg"
            >
              <span>Open source</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="border border-hairline bg-mat p-2 sm:p-3">
      {/* Always matte cinema black underneath so Dark Mode never flashes white */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#09090a]">
        {!activated ? (
          <button
            type="button"
            onClick={() => setActivated(true)}
            aria-label={`Play ${filmTitle} video`}
            className="group relative block h-full w-full cursor-pointer text-left"
          >
            {posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={posterUrl}
                alt={posterAlt || `${filmTitle} film frame`}
                className="block h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[#141416] text-[#9b9890]">
                <span className="font-display text-2xl">{filmTitle}</span>
              </div>
            )}

            <span className="pointer-events-none absolute inset-0 bg-black/25 transition-colors group-hover:bg-black/15" />

            <span className="absolute bottom-3 left-3 bg-[#141413]/90 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.06em] text-[#f7f5f0] tabular-nums">
              {embed.provider.toUpperCase()} · {filmTitle}
            </span>

            <span className="absolute top-1/2 left-1/2 flex h-14 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1.5 border border-[#141413] bg-[#f7f5f0]/95 font-mono text-xs uppercase tracking-[0.08em] text-[#141413] transition-colors group-hover:border-accent group-hover:bg-accent group-hover:text-on-accent">
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Play</span>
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

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2.5 font-mono text-xs text-muted tabular-nums">
        <span>
          {seekMs != null && seekMs > 0
            ? `LAST JUMP: ${msToMmss(seekMs)}`
            : `SOURCE: ${embed.provider.toUpperCase()}`}
        </span>
        {isSafeHttpUrl(sourceUrl) && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-ink underline decoration-hairline underline-offset-4 hover:decoration-accent"
          >
            <span>Open original</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}
