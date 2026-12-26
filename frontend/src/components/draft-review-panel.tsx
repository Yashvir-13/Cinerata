"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Check, Plus, Trash2 } from "lucide-react";

import { Button } from "./ui/button";
import { formatDepartment, mmssToMs, msToMmss } from "@/lib/format";
import type { Department, DraftNotePayload, NoteDetail, QuoteItem } from "@/lib/types";

const DEPARTMENTS: Department[] = [
  "directing",
  "writing",
  "production",
  "camera",
  "lighting",
  "production_design",
  "costume",
  "editing",
  "color",
  "sound",
  "music",
  "vfx",
  "budget",
];

interface DraftReviewPanelProps {
  draft: DraftNotePayload | null;
  onChange: (draft: DraftNotePayload) => void;
  onApprove: () => void;
  canPublish?: boolean;
  onSave?: () => void;
  isSaving?: boolean;
  onSubmitForReview?: () => void;
  isSubmittingReview?: boolean;
  isSubmitting: boolean;
  submitStage: string | null;
  isPublishing: boolean;
  error: string | null;
  publishedNote: NoteDetail | null;
  mismatchedQuotes: string[];
  draftSavedMessage?: string | null;
}

export function DraftReviewPanel({
  draft,
  onChange,
  onApprove,
  canPublish = true,
  onSave,
  isSaving = false,
  onSubmitForReview,
  isSubmittingReview = false,
  isSubmitting,
  submitStage,
  isPublishing,
  error,
  publishedNote,
  mismatchedQuotes,
  draftSavedMessage,
}: DraftReviewPanelProps) {
  const [newTag, setNewTag] = React.useState("");

  if (isSubmitting) {
    return (
      <section
        aria-live="polite"
        className="border border-hairline bg-surface-bright p-6"
      >
        <div className="mb-5 border-b border-hairline pb-4 font-mono text-xs uppercase tracking-[0.08em] text-ink">
          Review Draft
        </div>
        <div className="space-y-4 py-8">
          <p className="font-display text-2xl text-ink">{submitStage || "Reading source..."}</p>
          <p className="text-sm text-muted">
            Reading source → Drafting note → Checking quotes against the transcript.
          </p>
          <div className="space-y-3 pt-4">
            <div className="editorial-skeleton h-16 w-full" />
            <div className="editorial-skeleton h-16 w-full" />
            <div className="editorial-skeleton h-16 w-full" />
          </div>
        </div>
      </section>
    );
  }

  if (!draft) {
    return (
      <section className="border border-hairline bg-surface-bright p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between border-b border-hairline pb-4 font-mono text-xs uppercase tracking-[0.08em]">
          <span className="text-ink">Review Draft</span>
          <span className="text-muted">Waiting</span>
        </div>
        <div className="pb-6">
          <h2 className="mb-2 font-display text-2xl text-ink">
            No draft generated yet.
          </h2>
          <p className="max-w-[46ch] text-sm leading-relaxed text-muted">
            Add a link, voice note, or transcript and optional frames on the left. Once ready, every section and quote appears here so you can edit and check it before publishing.
          </p>
        </div>

        <ol className="divide-y divide-hairline border-t border-hairline">
          {[
            ["Problem", "What went wrong or felt stuck during the scene"],
            ["What Failed", "First approach that didn't hold up"],
            ["How We Fixed It", "Practical solution the crew used"],
            ["Lesson", "Takeaway for the next shoot"],
          ].map(([label, hint]) => (
            <li key={label} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <span className="font-mono text-xs uppercase tracking-[0.08em] text-muted">
                {label}
              </span>
              <span className="text-xs text-muted/85">{hint}</span>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const verifiedCount = draft.quotes.filter((q) => q.verified).length;
  const checkCount = draft.quotes.length - verifiedCount;

  const updateField = <K extends keyof DraftNotePayload>(
    key: K,
    value: DraftNotePayload[K]
  ) => {
    onChange({ ...draft, [key]: value });
  };

  const updateQuote = (index: number, patch: Partial<QuoteItem>) => {
    const next = draft.quotes.map((q, i) => (i === index ? { ...q, ...patch } : q));
    updateField("quotes", next);
  };

  const removeQuote = (index: number) => {
    updateField(
      "quotes",
      draft.quotes.filter((_, i) => i !== index)
    );
  };

  const addTag = () => {
    const clean = newTag.trim().toLowerCase();
    if (!clean || draft.tags.includes(clean)) {
      setNewTag("");
      return;
    }
    updateField("tags", [...draft.tags, clean]);
    setNewTag("");
  };

  return (
    <section className="border border-hairline bg-surface-bright p-5 sm:p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-4">
        <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
          Review Draft
        </span>
        <span className="font-mono text-xs text-muted tabular-nums">
          {verifiedCount} VERIFIED · {checkCount} NEEDS CHECK
        </span>
      </div>

      {draftSavedMessage && (
        <div className="mb-5 border border-hairline bg-mat px-3 py-2.5 text-sm text-ink">
          {draftSavedMessage}
        </div>
      )}

      {mismatchedQuotes.length > 0 && (
        <div className="mb-5 border border-check bg-check-bg px-3.5 py-3 text-sm text-check-ink">
          <div className="mb-1 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.06em]">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{mismatchedQuotes.length} quote(s) need checking</span>
          </div>
          <p className="text-xs">
            Compare flagged lines against the original source wording before publishing.
          </p>
        </div>
      )}

      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-8">
            <label
              htmlFor="draft-title"
              className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
            >
              Note Title
            </label>
            <input
              id="draft-title"
              type="text"
              value={draft.title}
              onChange={(event) => updateField("title", event.target.value)}
              className="w-full border border-hairline bg-bg px-3 py-2 font-display text-xl text-ink focus:border-ink focus:outline-none"
            />
          </div>
          <div className="sm:col-span-4">
            <label
              htmlFor="draft-dept"
              className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
            >
              Department
            </label>
            <select
              id="draft-dept"
              value={draft.department}
              onChange={(event) =>
                updateField("department", event.target.value as Department)
              }
              className="min-h-[46px] w-full border border-hairline bg-bg px-2.5 py-2 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none"
            >
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {formatDepartment(dept)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(
          [
            ["problem", "Problem", 3],
            ["failed_attempt", "What Failed (optional)", 3],
            ["fix", "How We Fixed It", 4],
            ["lesson", "Lesson (optional)", 2],
          ] as const
        ).map(([key, label, rows]) => (
          <div key={key} className="border-t border-hairline pt-5">
            <label
              htmlFor={`draft-${key}`}
              className="mb-2 block font-mono text-xs uppercase tracking-[0.08em] text-ink"
            >
              {label}
            </label>
            <textarea
              id={`draft-${key}`}
              rows={rows}
              value={draft[key] ?? ""}
              onChange={(event) => updateField(key, event.target.value)}
              className="w-full border border-hairline bg-bg p-3 text-[0.9375rem] leading-relaxed text-ink focus:border-ink focus:outline-none"
            />
          </div>
        ))}

        {/* Quotes verification list */}
        <div className="border-t border-hairline pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Source Quotes ({draft.quotes.length})
            </div>
            <button
              type="button"
              onClick={() =>
                updateField("quotes", [
                  ...draft.quotes,
                  {
                    quote: "",
                    start_ms: 0,
                    verified: false,
                    speaker: null,
                    speaker_role: null,
                  },
                ])
              }
              className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.06em] text-muted hover:text-ink cursor-pointer"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add quote
            </button>
          </div>
          {draft.quotes.length === 0 ? (
            <p className="text-sm text-muted">
              No quotes attached to this draft. Add verbatim lines and timestamps from the original source if available.
            </p>
          ) : (
            <div className="space-y-3">
              {draft.quotes.map((q, idx) => (
                <div key={idx} className="border border-hairline bg-bg p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    {q.verified ? (
                      <span className="inline-flex items-center gap-1 bg-verified-bg px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.05em] text-verified-ink">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Verified in source
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 bg-check-bg px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.05em] text-check-ink">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        Needs check
                      </span>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="Quote timestamp (MM:SS)"
                        defaultValue={msToMmss(q.start_ms)}
                        onBlur={(event) => {
                          const parsed = mmssToMs(event.target.value);
                          if (parsed !== null) {
                            updateQuote(idx, { start_ms: parsed });
                          }
                        }}
                        placeholder="00:00"
                        className="w-16 border border-hairline bg-surface-bright px-1.5 py-0.5 text-center font-mono text-xs text-ink tabular-nums focus:border-ink focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => removeQuote(idx)}
                        aria-label="Remove quote"
                        className="text-muted hover:text-ink cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={q.quote}
                    onChange={(event) => updateQuote(idx, { quote: event.target.value })}
                    className="mb-2 w-full border border-hairline bg-surface-bright p-2 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      aria-label="Quote speaker"
                      value={q.speaker ?? ""}
                      onChange={(event) => updateQuote(idx, { speaker: event.target.value || null })}
                      placeholder="Speaker (e.g. Greig Fraser)"
                      className="border border-hairline bg-surface-bright px-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                    />
                    <input
                      type="text"
                      aria-label="Speaker role"
                      value={q.speaker_role ?? ""}
                      onChange={(event) =>
                        updateQuote(idx, { speaker_role: event.target.value || null })
                      }
                      placeholder="Role (e.g. Cinematographer)"
                      className="border border-hairline bg-surface-bright px-2.5 py-1.5 text-xs text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tags */}
        <div className="border-t border-hairline pt-5">
          <div className="mb-2 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Tags
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {draft.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  updateField(
                    "tags",
                    draft.tags.filter((t) => t !== tag)
                  )
                }
                className="border border-hairline bg-bg px-2 py-1 font-mono text-xs uppercase text-ink hover:border-accent hover:text-accent cursor-pointer"
                aria-label={`Remove tag ${tag}`}
              >
                {tag} ×
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTag}
              onChange={(event) => setNewTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addTag();
                }
              }}
              placeholder="Add tag (e.g. echo)"
              className="flex-1 border border-hairline bg-bg px-3 py-1.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
            />
            <Button type="button" variant="outline" size="sm" onClick={addTag}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </Button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 border border-danger bg-danger-bg px-3 py-2.5 text-sm text-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-5">
          {onSave && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isSaving || isPublishing}
              onClick={onSave}
            >
              {isSaving ? "Saving..." : canPublish ? "Save changes" : "Save draft"}
            </Button>
          )}

          {canPublish ? (
            <Button
              type="button"
              variant="accent"
              size="lg"
              className="w-full sm:w-auto sm:flex-1"
              disabled={isPublishing || Boolean(publishedNote)}
              onClick={onApprove}
            >
              {isPublishing
                ? "Publishing..."
                : publishedNote
                  ? "Published"
                  : "Approve & Publish"}
            </Button>
          ) : onSubmitForReview ? (
            <Button
              type="button"
              variant="accent"
              size="lg"
              className="w-full sm:w-auto sm:flex-1"
              disabled={isSubmittingReview || isSaving}
              onClick={onSubmitForReview}
            >
              {isSubmittingReview ? "Submitting..." : "Submit for review"}
            </Button>
          ) : null}
        </div>

        {publishedNote && (
          <div className="border border-verified bg-verified-bg px-4 py-3 text-sm text-verified-ink">
            <p className="mb-2 font-mono text-xs uppercase tracking-[0.06em]">
              Scene note published to {publishedNote.film_title}
            </p>
            <Link
              href={`/notes/${encodeURIComponent(publishedNote.slug)}`}
              className="font-mono text-xs uppercase underline underline-offset-4"
            >
              View published note →
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
