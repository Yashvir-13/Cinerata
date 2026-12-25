import type { BudgetTier, Department } from "./types";

export interface NotesQueryKeyParams {
  department?: Department | "";
  budget_tier?: BudgetTier | "";
  tag?: string;
  sort?: "newest" | "oldest" | "title";
  limit?: number;
  offset?: number;
}

export interface SearchQueryKeyParams {
  q: string;
  department?: Department | "";
  budget_tier?: BudgetTier | "";
  limit?: number;
}

// Shared TanStack Query keys so Back navigation hits cache and mutations invalidate cleanly.
export const queryKeys = {
  departments: ["departments"] as const,
  notes: (params: NotesQueryKeyParams) =>
    [
      "notes",
      {
        department: params.department ?? "",
        budget_tier: params.budget_tier ?? "",
        tag: params.tag ?? "",
        sort: params.sort ?? "newest",
        limit: params.limit ?? 12,
        offset: params.offset ?? 0,
      },
    ] as const,
  notesInfinite: (params: Omit<NotesQueryKeyParams, "offset">) =>
    [
      "notes-infinite",
      {
        department: params.department ?? "",
        budget_tier: params.budget_tier ?? "",
        tag: params.tag ?? "",
        sort: params.sort ?? "newest",
        limit: params.limit ?? 12,
      },
    ] as const,
  search: (params: SearchQueryKeyParams) =>
    [
      "search",
      {
        q: params.q.trim(),
        department: params.department ?? "",
        budget_tier: params.budget_tier ?? "",
        limit: params.limit ?? 20,
      },
    ] as const,
  noteDetail: (slug: string) => ["note", slug] as const,
  film: (id: string) => ["film", id] as const,
  person: (id: string) => ["person", id] as const,
  myDrafts: ["drafts", "mine"] as const,
  reviewQueue: (status?: string) => ["review", "queue", status ?? "pending"] as const,
  draft: (id: string) => ["draft", id] as const,
};
