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

export type UserRole = "reader" | "curator" | "admin";

export interface QuoteItem {
  quote: string;
  start_ms: number;
  end_ms?: number | null;
  verified: boolean;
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
  tags: string[];
  film_title: string;
  film_year: number | null;
  budget_tier: BudgetTier;
  cover_url?: string | null;
  poster_url?: string | null;
  cover_is_poster?: boolean;
  quote_count?: number;
  media_count?: number;
  submitted_by_kind: ContributorKind;
  contributor_verified: boolean;
  published_at: string | null;
}

export interface NoteDetail {
  id: string;
  slug: string;
  title: string;
  department: Department;
  problem: string;
  failed_attempt: string;
  fix: string;
  lesson: string;
  tags: string[];
  quotes: QuoteItem[];
  media: MediaItem[];
  source_type: SourceType;
  source_url: string | null;
  status: NoteStatus;
  submitted_by_kind: ContributorKind;
  submitted_by_name: string | null;
  contributor_verified: boolean;
  film_title: string;
  film_year: number | null;
  budget_tier: BudgetTier;
  source_embed_url?: string | null;
  poster_url?: string | null;
  credits: CreditInput[];
  published_at: string | null;
  created_at: string | null;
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
  submitted_by_kind: ContributorKind;
  contributor_verified: boolean;
  error_message: string | null;
  mismatched_quotes: string[];
}

export interface DraftNotePayload {
  title: string;
  department: Department;
  problem: string;
  failed_attempt: string;
  fix: string;
  lesson: string;
  tags: string[];
  quotes: QuoteItem[];
}

export interface DraftNoteResponse extends DraftNotePayload {
  id: string;
  slug: string;
  mismatched_quotes: string[];
  raw_transcript: string;
  status: NoteStatus;
  submitted_by_kind: ContributorKind;
  submitted_by_name: string | null;
  contributor_verified: boolean;
}

export interface CurrentUser {
  user_id: string;
  email: string | null;
  role: UserRole;
  verified_person_id: string | null;
}
