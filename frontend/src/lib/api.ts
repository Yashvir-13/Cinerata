import type {
  BudgetTier,
  CreditInput,
  CurrentUser,
  Department,
  DraftNotePayload,
  DraftNoteResponse,
  FilmDetail,
  FilmDirectoryItem,
  FilmLookupItem,
  LookupResponse,
  NoteDetail,
  NoteQueueItem,
  NoteSummary,
  PersonDetail,
  PersonDirectoryItem,
  PersonLookupItem,
  PresignUploadRequest,
  PresignUploadResponse,
  SearchResponse,
  SubmissionRequest,
  SubmissionResponse,
  UpdateNoteRequest,
} from "./types";

const DEFAULT_API_URL = "http://localhost:8000";

function getBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  return (configured || DEFAULT_API_URL).replace(/\/+$/, "");
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface RequestOptions extends RequestInit {
  token?: string | null;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (rest.body && !mergedHeaders.has("Content-Type")) {
    mergedHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    mergedHeaders.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      ...rest,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      0,
      "Could not reach the Cinerata server. Check that the backend is running."
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const payload = (await response.json()) as { detail?: unknown };
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        detail = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail.length > 0) {
        const first = payload.detail[0] as { msg?: string };
        if (first?.msg) detail = first.msg;
      }
    } catch {
      // Fall back to status-based plain-English message.
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export interface ListNotesParams {
  department?: Department | "";
  budget_tier?: BudgetTier | "";
  tag?: string;
  sort?: "newest" | "oldest" | "title";
  limit?: number;
  offset?: number;
}

export const api = {
  getDepartments(signal?: AbortSignal): Promise<Partial<Record<Department, number>>> {
    return requestJson("/api/departments", { signal });
  },

  listNotes(params: ListNotesParams = {}, signal?: AbortSignal): Promise<NoteSummary[]> {
    const query = new URLSearchParams();
    if (params.department) query.set("department", params.department);
    if (params.budget_tier) query.set("budget_tier", params.budget_tier);
    if (params.tag) query.set("tag", params.tag);
    if (params.sort) query.set("sort", params.sort);
    if (params.limit != null) query.set("limit", String(params.limit));
    if (params.offset != null) query.set("offset", String(params.offset));
    const qs = query.toString();
    return requestJson(`/api/notes${qs ? `?${qs}` : ""}`, { signal });
  },

  getNoteBySlug(slug: string, signal?: AbortSignal): Promise<NoteDetail> {
    return requestJson(`/api/notes/${encodeURIComponent(slug)}`, { signal });
  },

  searchNotes(
    params: {
      q: string;
      department?: Department | "";
      budget_tier?: BudgetTier | "";
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<SearchResponse> {
    const query = new URLSearchParams();
    query.set("q", params.q);
    if (params.department) query.set("department", params.department);
    if (params.budget_tier) query.set("budget_tier", params.budget_tier);
    if (params.limit != null) query.set("limit", String(params.limit));
    return requestJson(`/api/search?${query.toString()}`, { signal });
  },

  lookupFilms(q: string, signal?: AbortSignal): Promise<LookupResponse<FilmLookupItem>> {
    return requestJson(`/api/lookup/films?q=${encodeURIComponent(q)}`, { signal });
  },

  lookupPeople(q: string, signal?: AbortSignal): Promise<LookupResponse<PersonLookupItem>> {
    return requestJson(`/api/lookup/people?q=${encodeURIComponent(q)}`, { signal });
  },

  getFilmCredits(
    tmdbId: number,
    signal?: AbortSignal
  ): Promise<LookupResponse<CreditInput>> {
    return requestJson(`/api/lookup/films/${tmdbId}/credits`, { signal });
  },

  getMe(token: string): Promise<CurrentUser> {
    return requestJson("/api/me", { token });
  },

  presignUpload(body: PresignUploadRequest, token?: string | null): Promise<PresignUploadResponse> {
    return requestJson("/api/uploads/presign", {
      method: "POST",
      body: JSON.stringify(body),
      token,
    });
  },

  submitSource(body: SubmissionRequest, token?: string | null): Promise<SubmissionResponse> {
    return requestJson("/api/submissions", {
      method: "POST",
      body: JSON.stringify(body),
      token,
    });
  },

  getNoteDraft(noteId: string, token?: string | null): Promise<DraftNoteResponse> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/draft`, { token });
  },

  approveNote(
    noteId: string,
    body: DraftNotePayload,
    token?: string | null
  ): Promise<NoteDetail> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/approve`, {
      method: "POST",
      body: JSON.stringify(body),
      token,
    });
  },

  listMyNotes(token: string, signal?: AbortSignal): Promise<NoteQueueItem[]> {
    return requestJson("/api/notes/mine", { token, signal, cache: "no-store" });
  },

  listReviewQueue(token: string, signal?: AbortSignal): Promise<NoteQueueItem[]> {
    return requestJson("/api/queue", { token, signal, cache: "no-store" });
  },

  updateNote(
    noteId: string,
    body: UpdateNoteRequest,
    token: string
  ): Promise<{ id: string; slug: string; status: string; mismatched_quotes: string[] }> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
      token,
    });
  },

  submitForReview(noteId: string, token: string): Promise<{ id: string; status: string }> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/submit-for-review`, {
      method: "POST",
      token,
    });
  },

  retryDraft(
    noteId: string,
    token: string
  ): Promise<{ id: string; slug: string; status: string; mismatched_quotes: string[] }> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/retry-draft`, {
      method: "POST",
      token,
    });
  },

  verifyContributor(
    noteId: string,
    token: string
  ): Promise<{ id: string; contributor_verified: boolean }> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/verify-contributor`, {
      method: "POST",
      token,
    });
  },

  unpublishNote(
    noteId: string,
    token: string
  ): Promise<{ id: string; slug: string; status: string }> {
    return requestJson(`/api/notes/id/${encodeURIComponent(noteId)}/unpublish`, {
      method: "POST",
      token,
    });
  },

  async deleteNote(noteId: string, token: string): Promise<void> {
    const response = await fetch(`${getBaseUrl()}/api/notes/id/${encodeURIComponent(noteId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      let detail = `Request failed (${response.status}).`;
      try {
        const payload = (await response.json()) as { detail?: string };
        if (payload.detail) detail = payload.detail;
      } catch {
        // Use fallback status text.
      }
      throw new ApiError(response.status, detail);
    }
  },

  listFilms(signal?: AbortSignal): Promise<FilmDirectoryItem[]> {
    return requestJson("/api/films", { signal });
  },

  listPeople(signal?: AbortSignal): Promise<PersonDirectoryItem[]> {
    return requestJson("/api/people", { signal });
  },

  getFilm(id: string, signal?: AbortSignal): Promise<FilmDetail> {
    return requestJson(`/api/films/${encodeURIComponent(id)}`, { signal });
  },

  getPerson(id: string, signal?: AbortSignal): Promise<PersonDetail> {
    return requestJson(`/api/people/${encodeURIComponent(id)}`, { signal });
  },
};

/** Upload a validated File directly to a presigned PUT URL with progress updates. */
export function uploadFileWithProgress(
  uploadUrl: string,
  file: File,
  onProgress: (percent: number) => void,
  contentType?: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl, true);
    xhr.setRequestHeader(
      "Content-Type",
      contentType || file.type || "application/octet-stream"
    );
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (${xhr.status}). Please try again.`));
      }
    });
    xhr.addEventListener("error", () => {
      reject(new Error("Upload was interrupted. Check your connection and try again."));
    });
    xhr.send(file);
  });
}
