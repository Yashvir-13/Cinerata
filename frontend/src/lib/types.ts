// Shared TypeScript types mirroring FastAPI domain enums and schemas.

export type Department =
  | "directing"
  | "writing"
  | "production"
  | "camera"
  | "lighting"
  | "production_design"
  | "costume"
  | "editing"
  | "color"
  | "sound"
  | "music"
  | "vfx"
  | "budget";

export type BudgetTier = "no_budget" | "low" | "indie" | "studio";

export type ContributorKind = "filmmaker" | "community" | "editorial";

export type CreditRole =
  | "director"
  | "writer"
  | "producer"
  | "cinematographer"
  | "lighting"
  | "camera"
  | "editor"
  | "colorist"
  | "sound"
  | "composer"
  | "production_design"
  | "costume"
  | "vfx"
  | "cast"
  | "other";

export type MediaKind = "before" | "after" | "bts" | "clip";

export type SourceType = "url" | "audio" | "text";

export type NoteStatus = "draft" | "in_review" | "published";

export type IntakeStatus = "queued" | "running" | "ready" | "failed";

export type IntakeStage =
  | "queued"
  | "ingesting"
  | "drafting"
  | "verifying"
  | "done"
  | "failed";

export type UserRole = "reader" | "curator" | "admin";

export interface QuoteItem {
  quote: string;
  start_ms: number;
  end_ms?: number | null;
  verified: boolean;
  speaker?: string | null;
  speaker_role?: string | null;
  source_name?: string | null;
}

export interface LeadQuotePreview {
  quote: string;
  start_ms: number;
  speaker?: string | null;
  speaker_role?: string | null;
  source_name?: string | null;
}

export interface MediaItem {
  storage_key: string;
  kind: MediaKind;
  caption: string;
  start_ms?: number | null;
  // Client-only display URL returned from presign during upload review.
  preview_url?: string;
}

export interface CreditInput {
  name: string;
  role: CreditRole;
  job_title?: string | null;
  tmdb_person_id?: number | null;
  person_id?: string | null;
  character_name?: string | null;
  profile_url?: string | null;
}

export interface FilmInput {
  title: string;
  year?: number | null;
  tmdb_id?: number | null;
  poster_url?: string | null;
  film_url?: string | null;
  source_embed_url?: string | null;
  budget_tier: BudgetTier;
}

export interface NoteSummary {
  id: string;
  slug: string;
  title: string;
  department: Department;
  problem: string;
  source_name?: string | null;
  diagram_key?: string | null;
  lead_quote?: LeadQuotePreview | null;
  tags: string[];
  film_title: string;
  film_year: number | null;
  budget_tier: BudgetTier;
  cover_url?: string | null;
  poster_url?: string | null;
  backdrop_url?: string | null;
  accent_light?: string | null;
  accent_dark?: string | null;
  has_video?: boolean;
  has_comparison?: boolean;
  cover_is_poster?: boolean;
  quote_count?: number;
  media_count?: number;
  submitted_by_kind: ContributorKind;
  contributor_verified: boolean;
  published_at: string | null;
}

export interface NoteNavSummary {
  slug: string;
  title: string;
  film_title: string;
}

export interface NoteDetail {
  id: string;
  slug: string;
  title: string;
  department: Department;
  problem: string;
  failed_attempt: string | null;
  fix: string;
  lesson: string | null;
  tags: string[];
  quotes: QuoteItem[];
  media: MediaItem[];
  source_type: SourceType;
  source_url: string | null;
  source_name?: string | null;
  diagram_key?: string | null;
  draft_mode?: "transcript" | "video_url" | null;
  caption_fallback_reason?: string | null;
  status: NoteStatus;
  submitted_by_kind: ContributorKind;
  submitted_by_name: string | null;
  contributor_verified: boolean;
  film_id: string;
  film_title: string;
  film_year: number | null;
  budget_tier: BudgetTier;
  source_embed_url?: string | null;
  poster_url?: string | null;
  backdrop_url?: string | null;
  accent_light?: string | null;
  accent_dark?: string | null;
  has_video?: boolean;
  has_comparison?: boolean;
  credits: CreditInput[];
  published_at: string | null;
  created_at: string | null;
  updated_at?: string | null;
  prev_note?: NoteNavSummary | null;
  next_note?: NoteNavSummary | null;
}

export interface SearchResultItem {
  scene_note_id: string;
  slug: string;
  title: string;
  department: Department;
  film_title: string;
  film_year?: number | null;
  budget_tier: BudgetTier;
  snippet: string;
  quote: string | null;
  start_ms: number | null;
  score: number;
  cover_url?: string | null;
  poster_url?: string | null;
  backdrop_url?: string | null;
  accent_light?: string | null;
  accent_dark?: string | null;
  source_name?: string | null;
  has_video?: boolean;
  has_comparison?: boolean;
  cover_is_poster?: boolean;
}

export interface SearchResponse {
  query: string;
  results: SearchResultItem[];
  message: string | null;
}

export interface FilmLookupItem {
  id?: string;
  tmdb_id: number | null;
  title: string;
  year: number | null;
  poster_url: string | null;
  budget_tier?: BudgetTier;
  source: "local" | "tmdb";
}

export interface PersonLookupItem {
  id?: string;
  tmdb_person_id: number | null;
  name: string;
  profile_url: string | null;
  source: "local" | "tmdb";
}

export interface LookupResponse<T> {
  items: T[];
  source_warning: string | null;
}

export interface PresignUploadRequest {
  filename: string;
  content_type: string;
  size_bytes: number;
  purpose: "image" | "clip" | "voice_note";
}

export interface PresignUploadResponse {
  upload_url: string;
  storage_key: string;
  public_url: string;
}

export interface SubmissionRequest {
  film: FilmInput;
  credits: CreditInput[];
  source_type: SourceType;
  source_url?: string | null;
  source_text?: string | null;
  audio_storage_key?: string | null;
  media: Array<Omit<MediaItem, "preview_url">>;
  submitted_by_kind: ContributorKind;
  submitted_by_name?: string | null;
}

export interface SubmissionResponse {
  id: string;
  slug: string;
  film_id: string;
  status: NoteStatus;
  intake_status?: IntakeStatus;
  intake_stage?: IntakeStage;
  draft_mode?: "transcript" | "video_url" | null;
  submitted_by_kind: ContributorKind;
  contributor_verified: boolean;
  error_message: string | null;
  mismatched_quotes: string[];
}

export interface DraftNotePayload {
  title: string;
  department: Department;
  problem: string;
  failed_attempt: string | null;
  fix: string;
  lesson: string | null;
  source_name?: string | null;
  diagram_key?: string | null;
  tags: string[];
  quotes: QuoteItem[];
}

export interface DraftNoteResponse extends DraftNotePayload {
  id: string;
  slug: string;
  film_id?: string;
  film_title?: string;
  film_year?: number | null;
  media?: MediaItem[];
  source_type?: SourceType;
  source_url?: string | null;
  mismatched_quotes: string[];
  raw_transcript: string;
  intake_status?: IntakeStatus;
  intake_stage?: IntakeStage;
  intake_error?: string | null;
  intake_attempts?: number;
  intake_started_at?: string | null;
  intake_finished_at?: string | null;
  intake_updated_at?: string | null;
  draft_mode?: "transcript" | "video_url" | null;
  caption_fallback_reason?: string | null;
  status: NoteStatus;
  submitted_by_kind: ContributorKind;
  submitted_by_name: string | null;
  contributor_verified: boolean;
  can_publish?: boolean;
}

export interface UpdateNoteRequest extends DraftNotePayload {
  media?: Array<Omit<MediaItem, "preview_url">>;
}

export interface NoteQueueItem {
  id: string;
  slug: string;
  title: string;
  department: Department;
  status: NoteStatus;
  intake_status?: IntakeStatus;
  intake_stage?: IntakeStage;
  intake_error?: string | null;
  film_id: string;
  film_title: string;
  film_year: number | null;
  submitted_by_kind: ContributorKind;
  submitted_by_name?: string | null;
  contributor_verified: boolean;
  quote_count: number;
  verified_quote_count: number;
  published_at?: string | null;
  created_at: string | null;
}

export interface FilmDirectoryItem {
  id: string;
  tmdb_id: number | null;
  title: string;
  year: number | null;
  poster_url: string | null;
  backdrop_url?: string | null;
  accent_light?: string | null;
  accent_dark?: string | null;
  budget_tier: BudgetTier;
  note_count: number;
}

export interface PersonDirectoryItem {
  id: string;
  tmdb_person_id: number | null;
  name: string;
  profile_url: string | null;
  primary_role: CreditRole;
  film_count: number;
  note_count: number;
}

export interface FilmDetail {
  id: string;
  tmdb_id: number | null;
  title: string;
  year: number | null;
  poster_url: string | null;
  backdrop_url?: string | null;
  accent_light?: string | null;
  accent_dark?: string | null;
  cover_url?: string | null;
  budget_tier: BudgetTier;
  credits: Array<{
    person_id: string;
    name: string;
    role: CreditRole;
    job_title: string | null;
    character_name: string | null;
  }>;
  notes: Array<{
    id: string;
    slug: string;
    title: string;
    department: Department;
    source_name?: string | null;
    cover_url?: string | null;
    backdrop_url?: string | null;
    cover_is_poster?: boolean;
  }>;
}

export interface PersonDetail {
  id: string;
  tmdb_person_id: number | null;
  name: string;
  profile_url: string | null;
  credits: Array<{
    film_id: string;
    film_title: string;
    film_year: number | null;
    role: CreditRole;
    job_title: string | null;
  }>;
  notes: Array<{
    id: string;
    slug: string;
    title: string;
    department: Department;
  }>;
}

export interface CurrentUser {
  user_id: string;
  email: string | null;
  role: UserRole;
  verified_person_id: string | null;
}

export type CorrectionIssueType = "quote" | "timestamp" | "credit" | "factual" | "link";
export type CorrectionStatus = "open" | "accepted" | "dismissed";

export interface PublicCorrectionItem {
  id: string;
  issue_type: CorrectionIssueType;
  curator_note: string;
  resolved_at: string;
}

export interface CuratorCorrectionItem {
  id: string;
  scene_note_id: string;
  note_slug: string;
  note_title: string;
  film_title: string;
  issue_type: CorrectionIssueType;
  quote_text: string | null;
  timestamp_ms: number | null;
  details: string;
  source_url: string | null;
  status: CorrectionStatus;
  curator_note: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface NoteEngagement {
  saved: boolean;
  studied: boolean;
}

export interface AccountSummary {
  role: UserRole;
  verified_person_id: string | null;
  note_counts: {
    draft: number;
    in_review: number;
    published: number;
  };
  saved_notes: Array<{
    id: string;
    slug: string;
    title: string;
    department: Department;
    film_title: string;
    film_year: number | null;
    saved_at: string;
  }>;
  studied_count: number;
  study_progress: Array<{
    department: Department;
    studied: number;
    total: number;
  }>;
  analytics_scope: "all" | "mine";
  analytics_totals: {
    views: number;
    saves: number;
    source_clicks: number;
    reads_completed: number;
  };
  note_stats: Array<{
    id: string;
    slug: string;
    title: string;
    film_title: string;
    views: number;
    saves: number;
    source_clicks: number;
    reads_completed: number;
  }>;
}
