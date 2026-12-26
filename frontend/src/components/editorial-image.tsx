import * as React from "react";

import { formatDepartment } from "@/lib/format";
import { cn } from "@/lib/utils";

interface EditorialImageProps {
  src?: string | null;
  alt: string;
  aspectClass?: string;
  department?: string;
  filmTitle?: string;
  /** When true, frames a portrait TMDB poster uncropped on a quiet neutral surface. */
  isPoster?: boolean;
  priority?: boolean;
  fetchPriority?: "high" | "low";
  className?: string;
  style?: React.CSSProperties;
}

/** Borderless edge-to-edge editorial still/poster frame used across Cinerata. */
export function EditorialImage({
  src,
  alt,
  aspectClass = "aspect-[16/9]",
  department,
  filmTitle,
  isPoster = false,
  priority = false,
  fetchPriority,
  className,
  style,
}: EditorialImageProps) {
  return (
    <div
      style={style}
      className={cn(
        "editorial-still-frame relative w-full overflow-hidden bg-mat",
        aspectClass,
        className
      )}
    >
      {src ? (
        isPoster ? (
          // Keep TMDB posters completely uncropped and unaltered (per TMDB API Terms of Use).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={fetchPriority}
            className="mx-auto block h-full w-auto max-w-full object-contain"
          />
        ) : (
          // Plain <img> keeps remote TMDB/Supabase stills sharp and full-bleed.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={fetchPriority}
            className="block h-full w-full object-cover"
          />
        )
      ) : (
        <div className="flex h-full w-full flex-col justify-between p-5 text-muted">
          <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em]">
            <span>{department ? formatDepartment(department) : "Scene Frame"}</span>
            <span aria-hidden="true">16:9</span>
          </div>
          <div className="flex items-end justify-between gap-4 border-t border-hairline pt-2.5">
            <span className="font-display text-lg leading-tight text-ink">
              {filmTitle || "Production Note"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
