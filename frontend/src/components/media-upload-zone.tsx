"use client";

import * as React from "react";
import { AlertCircle, Trash2, Upload } from "lucide-react";

import { api, uploadFileWithProgress } from "@/lib/api";
import { mmssToMs, msToMmss } from "@/lib/format";
import type { MediaItem, MediaKind } from "@/lib/types";
import { cn } from "@/lib/utils";

// Must stay strictly in sync with backend/app/services/storage.py allowlists.
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CLIP_TYPES = new Set(["video/mp4", "video/quicktime"]);
export const VOICE_NOTE_TYPES = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/mp4",
  "audio/webm",
  "audio/x-m4a",
]);

const EXT_TO_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
};

/** Resolve canonical MIME type matching backend storage.py allowlists. */
export function normalizeUploadMime(file: File): string {
  const baseMime = (file.type || "").split(";", 1)[0].trim().toLowerCase();
  // Some browsers label .m4a as audio/x-m4a, while backend storage.py allowlists audio/mp4.
  if (baseMime === "audio/x-m4a") return "audio/mp4";
  if (baseMime) return baseMime;
  const dotIdx = file.name.lastIndexOf(".");
  if (dotIdx >= 0) {
    const ext = file.name.slice(dotIdx).toLowerCase();
    return EXT_TO_MIME[ext] ?? "";
  }
  return "";
}

export function validateClientMediaFile(
  file: File
):
  | { purpose: "image" | "clip"; defaultKind: MediaKind; contentType: string }
  | { error: string } {
  const baseMime = normalizeUploadMime(file);

  if (IMAGE_TYPES.has(baseMime)) {
    if (file.size <= 0) return { error: "Selected file is empty." };
    if (file.size > MAX_IMAGE_BYTES) {
      return {
        error: `"${file.name}" is too large. Images up to 15 MB; clips and voice notes up to 50 MB.`,
      };
    }
    return { purpose: "image", defaultKind: "bts", contentType: baseMime };
  }

  if (CLIP_TYPES.has(baseMime)) {
    if (file.size <= 0) return { error: "Selected file is empty." };
    if (file.size > MAX_MEDIA_BYTES) {
      return {
        error: `"${file.name}" is too large. Images up to 15 MB; clips and voice notes up to 50 MB.`,
      };
    }
    return { purpose: "clip", defaultKind: "clip", contentType: baseMime };
  }

  return {
    error: `"${file.name}" is not a supported format. Use JPG, PNG, WEBP, MP4, or MOV. Images up to 15 MB; clips and voice notes up to 50 MB.`,
  };
}

export function validateVoiceNoteFile(
  file: File
): { contentType: string } | { error: string } {
  const baseMime = normalizeUploadMime(file);
  if (!VOICE_NOTE_TYPES.has(baseMime) || baseMime === "audio/x-m4a") {
    return {
      error: `"${file.name}" is not a supported audio format. Use MP3, WAV, M4A, or WEBM.`,
    };
  }
  if (file.size <= 0) return { error: "Selected audio file is empty." };
  if (file.size > MAX_MEDIA_BYTES) {
    return {
      error: `"${file.name}" is too large. Images up to 15 MB; clips and voice notes up to 50 MB.`,
    };
  }
  return { contentType: baseMime };
}

interface MediaUploadZoneProps {
  items: MediaItem[];
  onChange: (items: MediaItem[]) => void;
  authToken?: string | null;
}

interface PendingUpload {
  id: string;
  name: string;
  progress: number;
}

export function MediaUploadZone({
  items,
  onChange,
  authToken,
}: MediaUploadZoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<PendingUpload[]>([]);

  const handleFiles = async (fileList: FileList | File[]) => {
    setError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const addedItems: MediaItem[] = [];

    for (const file of files) {
      const check = validateClientMediaFile(file);
      if ("error" in check) {
        setError(check.error);
        continue;
      }

      const uploadId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setPending((prev) => [...prev, { id: uploadId, name: file.name, progress: 0 }]);

      try {
        const presign = await api.presignUpload(
          {
            filename: file.name,
            content_type: check.contentType,
            size_bytes: file.size,
            purpose: check.purpose,
          },
          authToken
        );

        await uploadFileWithProgress(
          presign.upload_url,
          file,
          (pct) => {
            setPending((prev) =>
              prev.map((row) => (row.id === uploadId ? { ...row, progress: pct } : row))
            );
          },
          check.contentType
        );

        addedItems.push({
          storage_key: presign.storage_key,
          kind: check.defaultKind,
          caption: "",
          start_ms: null,
          preview_url: presign.public_url,
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Could not upload "${file.name}". Please try again.`
        );
      } finally {
        setPending((prev) => prev.filter((row) => row.id !== uploadId));
      }
    }

    if (addedItems.length > 0) {
      onChange([...items, ...addedItems]);
    }
  };

  const updateItem = (idx: number, patch: Partial<MediaItem>) => {
    onChange(items.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeItem = (idx: number) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  return (
    <section className="border border-hairline bg-mat p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
          02 / Photos, Frames &amp; Clips
        </span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="font-mono text-xs uppercase tracking-[0.06em] text-ink underline decoration-accent underline-offset-4 hover:text-accent cursor-pointer"
        >
          + Add media
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
        aria-label="Upload photos, frames, or short clips"
        className="sr-only"
        onChange={(event) => {
          if (event.target.files) {
            void handleFiles(event.target.files);
          }
          event.target.value = "";
        }}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files) {
            void handleFiles(event.dataTransfer.files);
          }
        }}
        className={cn(
          "mb-5 border border-dashed p-5 text-center transition-colors cursor-pointer",
          dragging
            ? "border-accent bg-accent-tint"
            : "border-outline-strong bg-surface-bright hover:border-ink"
        )}
      >
        <Upload className="mx-auto mb-2 h-4 w-4 text-muted" aria-hidden="true" />
        <p className="mb-1 text-sm text-ink">
          Drop Before/After stills, behind-the-scenes photos, or short clips
        </p>
        <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
          Images up to 15 MB · Clips and voice notes up to 50 MB
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 border border-danger bg-danger-bg px-3 py-2.5 text-sm text-danger-ink"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {pending.length > 0 && (
        <div className="mb-4 space-y-2.5" aria-live="polite">
          {pending.map((upload) => (
            <div key={upload.id} className="border border-hairline bg-surface-bright p-3">
              <div className="mb-1.5 flex items-center justify-between font-mono text-xs tabular-nums">
                <span className="truncate text-ink">{upload.name}</span>
                <span className="text-muted">{upload.progress}%</span>
              </div>
              <div className="h-1 w-full bg-hairline">
                <div
                  className="h-full bg-accent transition-[width] duration-150"
                  style={{ width: `${upload.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {items.map((item, idx) => (
            <div
              key={`${item.storage_key}-${idx}`}
              className="border border-hairline bg-surface-bright p-2.5"
            >
              <div className="relative mb-2.5 aspect-[16/9] w-full bg-surface-high overflow-hidden">
                {item.kind === "clip" ? (
                  <video
                    src={item.preview_url || item.storage_key}
                    preload="metadata"
                    className="block h-full w-full object-cover"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.preview_url || item.storage_key}
                    alt={item.caption || `${item.kind} frame`}
                    className="block h-full w-full object-cover"
                  />
                )}
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  aria-label="Remove uploaded media"
                  className="absolute top-1.5 right-1.5 inline-flex h-7 w-7 items-center justify-center bg-ink text-bg hover:bg-accent hover:text-on-accent cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mb-2 flex items-center gap-2">
                <label className="sr-only" htmlFor={`media-kind-${idx}`}>
                  Media role
                </label>
                <select
                  id={`media-kind-${idx}`}
                  value={item.kind}
                  onChange={(event) =>
                    updateItem(idx, { kind: event.target.value as MediaKind })
                  }
                  className="min-h-8 flex-1 border border-hairline bg-bg px-2 py-1 font-mono text-xs uppercase text-ink"
                >
                  <option value="before">Before</option>
                  <option value="after">After</option>
                  <option value="bts">BTS</option>
                  <option value="clip">Clip</option>
                </select>

                <label className="sr-only" htmlFor={`media-ts-${idx}`}>
                  Timestamp (MM:SS)
                </label>
                <input
                  id={`media-ts-${idx}`}
                  type="text"
                  defaultValue={item.start_ms != null ? msToMmss(item.start_ms) : ""}
                  placeholder="02:14"
                  onBlur={(event) => {
                    const parsed = mmssToMs(event.target.value);
                    updateItem(idx, { start_ms: parsed });
                  }}
                  className="min-h-8 w-16 border border-hairline bg-bg px-2 py-1 font-mono text-xs text-ink tabular-nums placeholder:text-muted"
                />
              </div>

              <label className="sr-only" htmlFor={`media-caption-${idx}`}>
                Caption
              </label>
              <input
                id={`media-caption-${idx}`}
                type="text"
                value={item.caption}
                placeholder="Short caption..."
                onChange={(event) => updateItem(idx, { caption: event.target.value })}
                className="w-full border-b border-hairline bg-transparent pb-1 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
