import type {
  BudgetTier,
  CreditInput,
  CurrentUser,
  Department,
  DraftNotePayload,
  DraftNoteResponse,
  FilmLookupItem,
  LookupResponse,
  NoteDetail,
  NoteSummary,
  PersonLookupItem,
  PresignUploadRequest,
  PresignUploadResponse,
  SearchResponse,
  SubmissionRequest,
  SubmissionResponse,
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
    return requestJson("/api/departments", { signal, cache: "no-store" });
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
    return requestJson(`/api/notes${qs ? `?${qs}` : ""}`, { signal, cache: "no-store" });
  },

  getNoteBySlug(slug: string, signal?: AbortSignal): Promise<NoteDetail> {
    return requestJson(`/api/notes/${encodeURIComponent(slug)}`, { signal, cache: "no-store" });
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
    return requestJson(`/api/search?${query.toString()}`, { signal, cache: "no-store" });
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

/** Optional client-side Supabase email/password sign-in via REST (zero extra SDK weight). */
export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export interface SupabaseAuthSession {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  user?: {
    id?: string;
    email?: string;
    user_metadata?: { display_name?: string; full_name?: string };
  };
}

function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error("Sign-in is not configured in this environment.");
  }
  return { url, anonKey };
}

export async function signInWithSupabasePassword(
  email: string,
  password: string
): Promise<SupabaseAuthSession> {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const payload = (await response.json().catch(() => ({}))) as SupabaseAuthSession & {
    error_description?: string;
    msg?: string;
  };
  if (!response.ok || !payload.access_token) {
    throw new Error(
      payload.error_description || payload.msg || "Email or password was not recognized."
    );
  }
  return payload;
}

export async function signUpWithSupabasePassword(
  email: string,
  password: string,
  displayName?: string
): Promise<{ session: SupabaseAuthSession | null; needsConfirmation: boolean }> {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/signup`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      data: displayName?.trim() ? { display_name: displayName.trim() } : undefined,
    }),
  });
  const payload = (await response.json().catch(() => ({}))) as SupabaseAuthSession & {
    error_description?: string;
    msg?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error_description || payload.msg || "Could not create your account right now."
    );
  }
  if (payload.access_token) {
    return { session: payload, needsConfirmation: false };
  }
  return { session: null, needsConfirmation: true };
}

export async function refreshSupabaseSession(
  refreshToken: string
): Promise<SupabaseAuthSession> {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const payload = (await response.json().catch(() => ({}))) as SupabaseAuthSession;
  if (!response.ok || !payload.access_token) {
    throw new Error("Session expired. Please sign in again.");
  }
  return payload;
}

export async function signOutFromSupabase(accessToken: string): Promise<void> {
  try {
    const { url, anonKey } = getSupabaseConfig();
    await fetch(`${url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    // Clearing local session state is sufficient if the remote logout call drops.
  }
}
