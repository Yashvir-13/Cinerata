import type {
  Department,
  FilmDetail,
  FilmDirectoryItem,
  NoteDetail,
  NoteSummary,
  PersonDetail,
  PersonDirectoryItem,
} from "./types";

const DEFAULT_API_URL = "http://localhost:8000";

function getServerApiUrl(): string {
  const configured =
    process.env.API_URL?.trim() || process.env.NEXT_PUBLIC_API_URL?.trim();
  return (configured || DEFAULT_API_URL).replace(/\/+$/, "");
}

async function serverGetJson<T>(
  path: string,
  revalidate = 60,
  tags: string[] = []
): Promise<T | null> {
  try {
    const response = await fetch(`${getServerApiUrl()}${path}`, {
      next: { revalidate, tags },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    // Allow pages to fall back cleanly to client fetching/retry if API is offline during SSR/build.
    return null;
  }
}

export async function fetchServerDepartments(): Promise<
  Partial<Record<Department, number>> | null
> {
  return serverGetJson<Partial<Record<Department, number>>>("/api/departments", 120, [
    "departments",
    "notes",
  ]);
}

export async function fetchServerNotes(params: {
  department?: Department | "";
  budget_tier?: string;
  tag?: string;
  sort?: "newest" | "oldest" | "title";
  limit?: number;
  offset?: number;
} = {}): Promise<NoteSummary[] | null> {
  const query = new URLSearchParams();
  if (params.department) query.set("department", params.department);
  if (params.budget_tier) query.set("budget_tier", params.budget_tier);
  if (params.tag) query.set("tag", params.tag);
  if (params.sort) query.set("sort", params.sort);
  if (params.limit != null) query.set("limit", String(params.limit));
  if (params.offset != null) query.set("offset", String(params.offset));
  const qs = query.toString();
  return serverGetJson<NoteSummary[]>(`/api/notes${qs ? `?${qs}` : ""}`, 60, ["notes"]);
}

export async function fetchServerNoteBySlug(slug: string): Promise<NoteDetail | null> {
  return serverGetJson<NoteDetail>(`/api/notes/${encodeURIComponent(slug)}`, 60, [
    "notes",
    `note:${slug}`,
  ]);
}

export async function fetchServerFilms(): Promise<FilmDirectoryItem[] | null> {
  return serverGetJson<FilmDirectoryItem[]>("/api/films", 120, ["films"]);
}

export async function fetchServerPeople(): Promise<PersonDirectoryItem[] | null> {
  return serverGetJson<PersonDirectoryItem[]>("/api/people", 120, ["people"]);
}

export async function fetchServerFilm(id: string): Promise<FilmDetail | null> {
  return serverGetJson<FilmDetail>(`/api/films/${encodeURIComponent(id)}`, 120, [
    "films",
    `film:${id}`,
  ]);
}

export async function fetchServerPerson(id: string): Promise<PersonDetail | null> {
  return serverGetJson<PersonDetail>(`/api/people/${encodeURIComponent(id)}`, 120, [
    "people",
    `person:${id}`,
  ]);
}
