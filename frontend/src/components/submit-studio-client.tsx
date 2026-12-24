"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Plus, Trash2, Upload } from "lucide-react";

import { useAuth } from "./auth-provider";
import { DraftReviewPanel } from "./draft-review-panel";
import { FilmCombobox, PersonCombobox } from "./entity-combobox";
import { MediaUploadZone, validateVoiceNoteFile } from "./media-upload-zone";
import { Button } from "./ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { api, uploadFileWithProgress } from "@/lib/api";
import { formatCreditRole } from "@/lib/format";
import type {
  BudgetTier,
  ContributorKind,
  CreditInput,
  CreditRole,
  DraftNotePayload,
  FilmInput,
  FilmLookupItem,
  MediaItem,
  NoteDetail,
  SourceType,
} from "@/lib/types";

const CREDIT_ROLES: CreditRole[] = [
  "director",
  "writer",
  "producer",
  "cinematographer",
  "lighting",
  "camera",
  "editor",
  "colorist",
  "sound",
  "composer",
  "production_design",
  "costume",
  "vfx",
  "cast",
  "other",
];

export function SubmitStudioClient() {
  const { user, loading: authLoading } = useAuth();
  const authToken = user?.accessToken ?? null;

  const [sourceType, setSourceType] = React.useState<SourceType>("url");
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [sourceText, setSourceText] = React.useState("");
  const [audioStorageKey, setAudioStorageKey] = React.useState<string | null>(null);
  const [audioFileName, setAudioFileName] = React.useState<string | null>(null);
  const [audioError, setAudioError] = React.useState<string | null>(null);
  const [audioProgress, setAudioProgress] = React.useState<number | null>(null);

  const [film, setFilm] = React.useState<FilmInput>({
    title: "",
    year: null,
    tmdb_id: null,
    poster_url: null,
    budget_tier: "low",
  });
  const [credits, setCredits] = React.useState<CreditInput[]>([]);
  const [creditsNote, setCreditsNote] = React.useState<string | null>(null);
  const [contributorKind, setContributorKind] =
    React.useState<ContributorKind>("community");
  const [contributorName, setContributorName] = React.useState("");
  const [media, setMedia] = React.useState<MediaItem[]>([]);

  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitStage, setSubmitStage] = React.useState<string | null>(null);
  const [draftId, setDraftId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<DraftNotePayload | null>(null);
  const [mismatchedQuotes, setMismatchedQuotes] = React.useState<string[]>([]);
  const [draftSavedMessage, setDraftSavedMessage] = React.useState<string | null>(null);
  const [isPublishing, setIsPublishing] = React.useState(false);
  const [publishError, setPublishError] = React.useState<string | null>(null);
  const [publishedNote, setPublishedNote] = React.useState<NoteDetail | null>(null);

  const handleSelectFilm = async (selected: FilmLookupItem) => {
    setFilm((prev) => ({
      ...prev,
      title: selected.title,
      year: selected.year,
      tmdb_id: selected.tmdb_id,
      poster_url: selected.poster_url,
      budget_tier: selected.budget_tier ?? prev.budget_tier,
    }));
    setCreditsNote(null);

    if (selected.tmdb_id) {
      try {
        const res = await api.getFilmCredits(selected.tmdb_id);
        if (res.items.length > 0) {
          setCredits(res.items.slice(0, 8));
          setCreditsNote(`Added ${Math.min(8, res.items.length)} suggested credits from TMDB.`);
        } else if (res.source_warning) {
          setCreditsNote(res.source_warning);
        }
      } catch {
        setCreditsNote("Could not fetch TMDB credits. Add crew names manually below.");
      }
    }
  };

  const handleVoiceNoteChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setAudioError(null);
    const validation = validateVoiceNoteFile(file);
    if ("error" in validation) {
      setAudioError(validation.error);
      return;
    }

    setAudioProgress(0);
    setAudioFileName(file.name);
    try {
      const presign = await api.presignUpload(
        {
          filename: file.name,
          content_type: validation.contentType,
          size_bytes: file.size,
          purpose: "voice_note",
        },
        authToken
      );
      await uploadFileWithProgress(
        presign.upload_url,
        file,
        setAudioProgress,
        validation.contentType
      );
      setAudioStorageKey(presign.storage_key);
    } catch (err) {
      setAudioStorageKey(null);
      setAudioFileName(null);
      setAudioError(
        err instanceof Error ? err.message : "Could not upload voice note."
      );
    } finally {
      setAudioProgress(null);
    }
  };

  const handleCreateDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setPublishError(null);
    setPublishedNote(null);
    setDraftSavedMessage(null);

    if (!film.title.trim()) {
      setFormError("Please choose a film or add an unlisted film title.");
      return;
    }
    if (sourceType === "url" && !sourceUrl.trim()) {
      setFormError("Please paste a link to the interview or video.");
      return;
    }
    if (sourceType === "text" && !sourceText.trim()) {
      setFormError("Please paste the source transcript.");
      return;
    }
    if (sourceType === "audio" && !audioStorageKey) {
      setFormError("Please upload a voice note first.");
      return;
    }

    setIsSubmitting(true);
    setSubmitStage("Reading source...");
    const stageTimer1 = window.setTimeout(
      () => setSubmitStage("Drafting note..."),
      900
    );
    const stageTimer2 = window.setTimeout(
      () => setSubmitStage("Checking quotes..."),
      2100
    );

    try {
      const cleanCredits = credits
        .filter((credit) => credit.name.trim().length > 0)
        .map((credit) => ({
          ...credit,
          name: credit.name.trim(),
          job_title: credit.job_title?.trim() || null,
        }));

      const response = await api.submitSource(
        {
          film: {
            ...film,
            title: film.title.trim(),
          },
          credits: cleanCredits,
          source_type: sourceType,
          source_url: sourceType === "url" ? sourceUrl.trim() : null,
          source_text: sourceType === "text" ? sourceText.trim() : null,
          audio_storage_key: sourceType === "audio" ? audioStorageKey : null,
          media: media.map(({ preview_url: _omit, ...rest }) => rest),
          submitted_by_kind: contributorKind,
          submitted_by_name: contributorName.trim() || null,
        },
        authToken
      );

      setDraftId(response.id);
      setMismatchedQuotes(response.mismatched_quotes ?? []);

      if (response.error_message) {
        setDraftSavedMessage(
          `Saved as a draft for review: ${response.error_message}`
        );
      }

      const fullDraft = await api.getNoteDraft(response.id, authToken);
      setDraft({
        title: fullDraft.title,
        department: fullDraft.department,
        problem: fullDraft.problem,
        failed_attempt: fullDraft.failed_attempt,
        fix: fullDraft.fix,
        lesson: fullDraft.lesson,
        tags: fullDraft.tags,
        quotes: fullDraft.quotes,
      });
      setMismatchedQuotes(fullDraft.mismatched_quotes ?? []);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Could not draft this scene note right now. Please try again."
      );
    } finally {
      window.clearTimeout(stageTimer1);
      window.clearTimeout(stageTimer2);
      setIsSubmitting(false);
      setSubmitStage(null);
    }
  };

  const handleApprove = async () => {
    if (!draftId || !draft) return;
    if (
      !draft.title.trim() ||
      !draft.problem.trim() ||
      !draft.failed_attempt.trim() ||
      !draft.fix.trim() ||
      !draft.lesson.trim()
    ) {
      setPublishError(
        "Title, Problem, What Failed, How We Fixed It, and Lesson must all be filled in before publishing."
      );
      return;
    }
    setPublishError(null);
    setIsPublishing(true);
    try {
      const published = await api.approveNote(draftId, draft, authToken);
      setPublishedNote(published);
    } catch (err) {
      setPublishError(
        err instanceof Error
          ? err.message
          : "Could not publish this note. Please check your sign-in permissions."
      );
    } finally {
      setIsPublishing(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-[1120px] px-5 py-16 sm:px-8 lg:px-12">
        <div className="editorial-skeleton mb-8 h-12 w-72" />
        <div className="editorial-skeleton h-72 w-full" />
      </div>
    );
  }

  // Exact Stitch SubmitAuthGate view for signed-out visitors.
  if (!user) {
    return (
      <div className="mx-auto max-w-[1120px] px-5 py-12 sm:px-8 sm:py-16 lg:px-12">
        <header className="mb-10 border-b border-hairline pb-8">
          <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Production Call Sheet · /Submit
          </div>
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2.1rem,4vw,3.1rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
          >
            Submit a Scene Note
          </h1>
        </header>

        <div className="grid grid-cols-12 items-start gap-10 lg:gap-12">
          <section className="col-span-12 border border-hairline bg-mat p-7 sm:p-8 lg:col-span-6">
            <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-accent">
              Sign in required to submit
            </div>
            <h2 className="mb-4 font-display text-3xl font-medium text-ink">
              Sign in to submit a Scene Note
            </h2>
            <p className="mb-8 text-[0.9375rem] leading-relaxed text-muted">
              Browsing and the Guide are open to everyone. Sign in to upload stills, draft a Scene Note, or review submissions before they are published.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/login?next=/submit"
                className="bg-accent px-7 py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-on-accent transition-opacity hover:opacity-90"
              >
                Sign in
              </Link>
              <Link
                href="/login?mode=create&next=/submit"
                className="border border-ink bg-surface-bright px-7 py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-ink hover:text-bg"
              >
                Create account
              </Link>
            </div>

            <p className="mt-8 border-t border-hairline pt-6 text-sm leading-relaxed text-muted">
              Every submitted note is checked by a curator to verify speaker quotes and timestamps against the original film or interview.
            </p>
          </section>

          <aside className="col-span-12 lg:col-span-6 lg:border-l lg:border-hairline lg:pl-10">
            <div className="flex items-center justify-between border-b border-hairline pb-4 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              <span>4-Part Scene Note Structure</span>
              <span>Draft Format</span>
            </div>

            <ol className="divide-y divide-hairline border-b border-hairline">
              {[
                ["01 / Problem", "TIMESTAMPED", "The concrete constraint on set—room echo, one practical lamp, cramped blocking, or missing coverage."],
                ["02 / What Failed", "HONEST RECORD", "What the crew tried first that did not hold up in rehearsal, on the monitor, or in the edit room."],
                ["03 / How We Fixed It", "STILLS & CLIPS", "The practical adjustment made on the day, paired with Before/After frames, lighting notes, or short clips."],
                ["04 / Lesson", "SOURCE QUOTE", "One plain takeaway for the next crew, tied to a verified quote from the director, DP, editor, or sound mixer."],
              ].map(([title, meta, body]) => (
                <li key={title} className="py-5">
                  <div className="mb-1.5 flex items-center justify-between gap-3 font-mono text-xs uppercase tracking-[0.08em]">
                    <span className="text-ink">{title}</span>
                    <span className="text-muted tabular-nums">{meta}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-10 pb-20 sm:px-8 lg:px-12">
      <header className="flex flex-col justify-between gap-6 border-b border-hairline pb-8 lg:flex-row lg:items-end">
        <div>
          <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
            Production Call Sheet · Intake &amp; Review
          </div>
          <h1
            tabIndex={-1}
            className="font-display text-[clamp(2.1rem,4vw,3.1rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
          >
            Submit a Scene Note
          </h1>
        </div>
        <p className="max-w-[44ch] text-[0.9375rem] leading-[1.55] text-muted">
          Add an interview link, voice note, or transcript, attach frames or short clips, and verify each quote before publishing.
        </p>
      </header>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border border-hairline bg-mat px-4 py-2.5 font-mono text-xs text-muted">
        <span>
          Signed in as <strong className="font-medium text-ink">{user.email}</strong> · Role:{" "}
          <span className="uppercase text-accent">{user.role}</span>
        </span>
        {user.role === "reader" && (
          <span className="text-[11px]">
            Drafts are saved for curator review before publishing.
          </span>
        )}
      </div>

      {/* Split Call-Sheet Studio */}
      <div className="grid grid-cols-12 items-start gap-8 pt-10 lg:gap-10">
        <div className="col-span-12 space-y-8 lg:col-span-6">
          <form id="submit-studio-form" onSubmit={handleCreateDraft} className="space-y-8">
            <section className="border border-hairline bg-mat p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between border-b border-hairline pb-4">
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
                  01 / Source &amp; Production Details
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.06em] text-muted">
                  Required
                </span>
              </div>

              {/* Source tabs */}
              <div className="mb-6">
                <span className="mb-2 block font-mono text-xs uppercase tracking-[0.06em] text-muted">
                  Source
                </span>
                <Tabs
                  value={sourceType}
                  onValueChange={(value) => setSourceType(value as SourceType)}
                >
                  <TabsList className="grid-cols-3">
                    <TabsTrigger value="url">Link</TabsTrigger>
                    <TabsTrigger value="audio">Voice Note</TabsTrigger>
                    <TabsTrigger value="text">Transcript</TabsTrigger>
                  </TabsList>

                  <TabsContent value="url">
                    <label
                      htmlFor="source-url"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Original Link
                    </label>
                    <input
                      id="source-url"
                      type="url"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={sourceUrl}
                      onChange={(event) => setSourceUrl(event.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full border border-hairline bg-surface-bright px-3 py-2.5 font-mono text-xs text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                    />
                  </TabsContent>

                  <TabsContent value="audio">
                    <label
                      htmlFor="voice-note-file"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Voice Note Upload
                    </label>
                    <div className="border border-dashed border-outline-strong bg-surface-bright p-4">
                      <input
                        id="voice-note-file"
                        type="file"
                        accept="audio/mpeg,audio/wav,audio/mp4,audio/webm,.mp3,.wav,.m4a,.webm"
                        onChange={handleVoiceNoteChange}
                        className="block w-full text-sm text-ink file:mr-4 file:border file:border-hairline file:bg-mat file:px-3 file:py-1.5 file:font-mono file:text-xs file:uppercase file:text-ink"
                      />
                      <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.05em] text-muted">
                        <Upload className="mr-1 inline h-3 w-3" aria-hidden="true" />
                        MP3, WAV, M4A, WEBM · Up to 50 MB
                      </p>
                      {audioProgress != null && (
                        <div className="mt-3 h-1 w-full bg-hairline">
                          <div
                            className="h-full bg-accent transition-[width] duration-150"
                            style={{ width: `${audioProgress}%` }}
                          />
                        </div>
                      )}
                      {audioStorageKey && audioFileName && (
                        <p className="mt-2 font-mono text-xs text-verified-ink">
                          Uploaded: {audioFileName}
                        </p>
                      )}
                      {audioError && (
                        <p
                          role="alert"
                          className="mt-2 flex items-start gap-1.5 text-xs text-danger-ink"
                        >
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{audioError}</span>
                        </p>
                      )}
                    </div>
                  </TabsContent>

                  <TabsContent value="text">
                    <label
                      htmlFor="source-text"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Source Transcript
                    </label>
                    <textarea
                      id="source-text"
                      rows={5}
                      value={sourceText}
                      onChange={(event) => setSourceText(event.target.value)}
                      placeholder="Paste the exact interview or Q&A transcript with timestamps if available..."
                      className="w-full border border-hairline bg-surface-bright p-3 text-sm leading-relaxed text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                    />
                  </TabsContent>
                </Tabs>
              </div>

              {/* Canonical film lookup + unlisted fallback */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="film-combobox"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                  >
                    Film Lookup (TMDB &amp; Local)
                  </label>
                  <FilmCombobox
                    id="film-combobox"
                    valueLabel={film.title ? `${film.title}${film.year ? ` (${film.year})` : ""}` : ""}
                    onSelectFilm={handleSelectFilm}
                    onAddUnlisted={(title) => {
                      setFilm((prev) => ({
                        ...prev,
                        title: title || prev.title,
                        tmdb_id: null,
                        poster_url: null,
                      }));
                      window.requestAnimationFrame(() => {
                        document.getElementById("film-title-input")?.focus();
                      });
                    }}
                  />
                </div>

                <div className="grid grid-cols-12 gap-4">
                  <div className="col-span-8">
                    <label
                      htmlFor="film-title-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Film Title
                    </label>
                    <input
                      id="film-title-input"
                      type="text"
                      required
                      value={film.title}
                      onChange={(event) =>
                        setFilm((prev) => ({ ...prev, title: event.target.value }))
                      }
                      placeholder="Enter film title"
                      className="w-full border border-hairline bg-surface-bright px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                  <div className="col-span-4">
                    <label
                      htmlFor="film-year-input"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Year
                    </label>
                    <input
                      id="film-year-input"
                      type="number"
                      min={1888}
                      max={2100}
                      inputMode="numeric"
                      value={film.year ?? ""}
                      onChange={(event) =>
                        setFilm((prev) => ({
                          ...prev,
                          year: event.target.value ? Number(event.target.value) : null,
                        }))
                      }
                      placeholder="2024"
                      className="w-full border border-hairline bg-surface-bright px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="budget-tier"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Budget Tier
                    </label>
                    <select
                      id="budget-tier"
                      value={film.budget_tier}
                      onChange={(event) =>
                        setFilm((prev) => ({
                          ...prev,
                          budget_tier: event.target.value as BudgetTier,
                        }))
                      }
                      className="min-h-10 w-full border border-hairline bg-surface-bright px-3 py-2 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none"
                    >
                      <option value="no_budget">No Budget</option>
                      <option value="low">Low Budget</option>
                      <option value="indie">Indie</option>
                      <option value="studio">Studio</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="contributor-kind"
                      className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Submitted By
                    </label>
                    <select
                      id="contributor-kind"
                      value={contributorKind}
                      onChange={(event) =>
                        setContributorKind(event.target.value as ContributorKind)
                      }
                      className="min-h-10 w-full border border-hairline bg-surface-bright px-3 py-2 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none"
                    >
                      <option value="community">Community</option>
                      <option value="filmmaker">Filmmaker / Crew</option>
                      <option value="editorial">Editorial</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contributor-name"
                    className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
                  >
                    Your Name (optional)
                  </label>
                  <input
                    id="contributor-name"
                    type="text"
                    value={contributorName}
                    onChange={(event) => setContributorName(event.target.value)}
                    placeholder="Credit line shown on the note"
                    className="w-full border border-hairline bg-surface-bright px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                  />
                </div>

                {/* Crew & Cast People lookup */}
                <div className="border-t border-hairline pt-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label
                      htmlFor="person-combobox"
                      className="font-mono text-xs uppercase tracking-[0.06em] text-muted"
                    >
                      Crew &amp; Cast Credits
                    </label>
                    {creditsNote && (
                      <span className="font-mono text-[11px] text-muted">{creditsNote}</span>
                    )}
                  </div>

                  <PersonCombobox
                    id="person-combobox"
                    onSelectPerson={(person) =>
                      setCredits((prev) => [
                        ...prev,
                        {
                          name: person.name,
                          tmdb_person_id: person.tmdb_person_id,
                          profile_url: person.profile_url,
                          role: "other",
                          job_title: "",
                        },
                      ])
                    }
                    onAddUnlisted={(name) =>
                      setCredits((prev) => [
                        ...prev,
                        {
                          name: name || "New Crew Member",
                          role: "other",
                          job_title: "",
                        },
                      ])
                    }
                  />

                  {credits.length > 0 && (
                    <ul className="mt-3 space-y-2">
                      {credits.map((credit, idx) => (
                        <li
                          key={`${credit.name}-${idx}`}
                          className="grid grid-cols-12 items-center gap-2 border border-hairline bg-surface-bright p-2"
                        >
                          <input
                            type="text"
                            aria-label="Crew member name"
                            value={credit.name}
                            onChange={(event) =>
                              setCredits((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, name: event.target.value } : row
                                )
                              )
                            }
                            className="col-span-5 border-b border-hairline bg-transparent px-1 py-1 text-sm text-ink focus:border-ink focus:outline-none"
                          />
                          <select
                            aria-label="Credit role"
                            value={credit.role}
                            onChange={(event) =>
                              setCredits((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, role: event.target.value as CreditRole }
                                    : row
                                )
                              )
                            }
                            className="col-span-5 border border-hairline bg-bg px-1.5 py-1 font-mono text-[11px] uppercase text-ink"
                          >
                            {CREDIT_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {formatCreditRole(role)}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Remove credit ${credit.name}`}
                            onClick={() =>
                              setCredits((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="col-span-2 flex items-center justify-end text-muted hover:text-ink cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setCredits((prev) => [
                        ...prev,
                        { name: "", role: "director", job_title: "Director" },
                      ])
                    }
                    className="mt-2.5 inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-muted hover:text-ink cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add blank credit line</span>
                  </button>
                </div>
              </div>
            </section>
          </form>

          {/* Media Upload Zone placed cleanly as 02 BEFORE the submit action */}
          <MediaUploadZone items={media} onChange={setMedia} authToken={authToken} />

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <Button
            type="submit"
            form="submit-studio-form"
            size="lg"
            className="w-full dark:bg-accent dark:text-on-accent dark:hover:opacity-90"
            disabled={isSubmitting}
          >
            {isSubmitting ? submitStage || "Drafting..." : "Create Draft for Review"}
          </Button>
        </div>

        {/* Right column: Draft Review Panel */}
        <div className="col-span-12 lg:col-span-6 lg:sticky lg:top-24">
          <DraftReviewPanel
            draft={draft}
            onChange={setDraft}
            onApprove={handleApprove}
            isSubmitting={isSubmitting}
            submitStage={submitStage}
            isPublishing={isPublishing}
            error={publishError}
            publishedNote={publishedNote}
            mismatchedQuotes={mismatchedQuotes}
            draftSavedMessage={draftSavedMessage}
          />
        </div>
      </div>
    </div>
  );
}
