import type { BudgetTier, ContributorKind, CreditRole, Department } from "./types";

/** Convert milliseconds to tabular `MM:SS` (or `H:MM:SS` for long talks). */
export function msToMmss(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms) || ms < 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Parse `MM:SS` or `H:MM:SS` into milliseconds. Returns null if malformed. */
export function mmssToMs(value: string): number | null {
  const clean = value.trim();
  if (!clean) return null;
  const parts = clean.split(":").map((part) => Number(part));
  if (parts.some((n) => !Number.isFinite(n) || n < 0 || !Number.isInteger(n))) {
    return null;
  }
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return (m * 60 + s) * 1000;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return (h * 3600 + m * 60 + s) * 1000;
  }
  return null;
}

const DEPARTMENT_LABELS: Record<Department, string> = {
  directing: "Directing",
  writing: "Writing",
  production: "Production",
  camera: "Camera",
  lighting: "Lighting",
  production_design: "Production Design",
  costume: "Costume",
  editing: "Editing",
  color: "Color",
  sound: "Sound",
  music: "Music",
  vfx: "VFX",
  budget: "Budget",
};

const BUDGET_LABELS: Record<BudgetTier, string> = {
  no_budget: "No Budget",
  low: "Low Budget",
  indie: "Indie",
  studio: "Studio",
};

const ROLE_LABELS: Record<CreditRole, string> = {
  director: "Director",
  writer: "Writer",
  producer: "Producer",
  cinematographer: "Cinematographer",
  lighting: "Lighting",
  camera: "Camera",
  editor: "Editor",
  colorist: "Colorist",
  sound: "Sound",
  composer: "Composer",
  production_design: "Production Design",
  costume: "Costume",
  vfx: "VFX",
  cast: "Cast",
  other: "Crew",
};

const CONTRIBUTOR_LABELS: Record<ContributorKind, string> = {
  filmmaker: "Filmmaker",
  community: "Community",
  editorial: "Editorial",
};

export function formatDepartment(dept: Department | string): string {
  return DEPARTMENT_LABELS[dept as Department] ?? dept.replaceAll("_", " ");
}

export function formatBudgetTier(tier: BudgetTier | string): string {
  return BUDGET_LABELS[tier as BudgetTier] ?? tier.replaceAll("_", " ");
}

export function formatCreditRole(role: CreditRole | string): string {
  return ROLE_LABELS[role as CreditRole] ?? role.replaceAll("_", " ");
}

export function formatContributorKind(kind: ContributorKind | string): string {
  return CONTRIBUTOR_LABELS[kind as ContributorKind] ?? kind;
}

export function formatMonthYear(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
  })
    .format(date)
    .toUpperCase();
}

/** Build a public URL for a Supabase Storage object key when env is configured. */
export function resolveMediaUrl(storageKey: string, previewUrl?: string): string {
  if (previewUrl) return previewUrl;
  if (
    /^https?:\/\//i.test(storageKey) ||
    storageKey.startsWith("/") ||
    storageKey.startsWith("data:image/")
  ) {
    return storageKey;
  }
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const bucket = (process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "cinerata-media").replace(
    /^\/+|\/+$/g,
    ""
  );
  if (supabaseUrl) {
    return `${supabaseUrl}/storage/v1/object/public/${bucket}/${storageKey
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }
  return storageKey;
}

/** Safe URL check before rendering external links or iframe embeds. */
export function isSafeHttpUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/** Parse YouTube/Vimeo links into an embed target. Returns null for unsupported links. */
export function parseVideoEmbed(
  rawUrl: string | null | undefined
): { provider: "youtube" | "vimeo"; id: string } | null {
  if (!isSafeHttpUrl(rawUrl)) return null;
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[\w-]{6,20}$/.test(id) ? { provider: "youtube", id } : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const vParam = url.searchParams.get("v");
      if (vParam && /^[\w-]{6,20}$/.test(vParam)) return { provider: "youtube", id: vParam };
      const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,20})/);
      if (match) return { provider: "youtube", id: match[1] };
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const match = url.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (match) return { provider: "vimeo", id: match[1] };
    }
  } catch {
    return null;
  }
  return null;
}

/** Estimate reading time in minutes from note text sections (at 210 wpm). */
export function estimateReadingTime(parts: Array<string | null | undefined>): string {
  const words = parts
    .filter((p): p is string => Boolean(p && p.trim()))
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 210));
  return `${minutes} min read`;
}

/** Return 1-2 uppercase initials for a person monogram tile. */
export function formatInitials(name: string): string {
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "?";
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

/** Return a safe internal slug-based view-transition name (CSS identifier-safe). */
export function safeViewTransitionName(prefix: string, slug: string): string {
  const cleaned = slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${prefix}-${cleaned || "item"}`;
}
