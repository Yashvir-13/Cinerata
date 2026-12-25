import * as React from "react";

import { formatDepartment } from "@/lib/format";
import { cn } from "@/lib/utils";

interface EditorialImageProps {
  src?: string | null;
  alt: string;
  aspectClass?: string;
  department?: string;
  filmTitle?: string;
  /** When true, frames a portrait TMDB poster uncropped over a soft tinted backdrop. */
  isPoster?: boolean;
  priority?: boolean;
  fetchPriority?: "high" | "low";
  className?: string;
  style?: React.CSSProperties;
}

/** Framed 0px editorial still/poster container used across Browse, Search, and Guide. */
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
        "editorial-still-frame relative w-full overflow-hidden border border-hairline bg-mat p-2",
        className
      )}
    >
      <div className={cn("relative w-full overflow-hidden bg-surface-high", aspectClass)}>
        {src ? (
          isPoster ? (
            // Keep TMDB posters completely uncropped and unaltered on a plain gallery mat
            // (no blurred derivative copy behind the image, per TMDB API Terms of Use).
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={alt}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={fetchPriority}
              className="mx-auto block h-full w-auto max-w-full object-contain py-2"
            />
          ) : (
            // Plain <img> keeps remote Supabase/TMDB frames fast and unclipped inside gallery mats.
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
          <div className="flex h-full w-full flex-col justify-between p-4 text-muted">
            <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em]">
              <span>{department ? formatDepartment(department) : "Scene Frame"}</span>
              <span aria-hidden="true">16:9</span>
            </div>
            <div className="flex items-end justify-between gap-4 border-t border-hairline pt-2.5">
              <span className="font-display text-lg leading-tight text-ink">
                {filmTitle || "Production Note"}
              </span>
              <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.06em]">
                Add still on submit
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
