import crypto from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

const ALLOWED_STATIC_TAGS = new Set(["departments", "notes", "films", "people"]);
const ALLOWED_TAG_PREFIXES = ["note:", "film:", "person:"];
const ALLOWED_PATH_PREFIXES = ["/", "/films", "/people", "/guide", "/notes/", "/feed.xml"];

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAllowedTag(tag: string): boolean {
  if (ALLOWED_STATIC_TAGS.has(tag)) return true;
  return ALLOWED_TAG_PREFIXES.some((prefix) => tag.startsWith(prefix) && tag.length > prefix.length);
}

function isAllowedPath(path: string): boolean {
  if (!path.startsWith("/") || path.includes("..")) return false;
  return ALLOWED_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix));
}

export async function POST(request: Request) {
  const expected = process.env.REVALIDATE_SECRET?.trim() ?? "";
  // Fail closed when unconfigured so nobody can flush server cache anonymously.
  if (!expected) {
    return NextResponse.json({ error: "Revalidation is not configured." }, { status: 503 });
  }

  const provided = request.headers.get("x-revalidate-secret")?.trim() ?? "";
  if (!secretsMatch(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let payload: { tags?: unknown; paths?: unknown };
  try {
    payload = (await request.json()) as { tags?: unknown; paths?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const tags = Array.isArray(payload.tags)
    ? payload.tags.filter((item): item is string => typeof item === "string" && isAllowedTag(item))
    : [];
  const paths = Array.isArray(payload.paths)
    ? payload.paths.filter((item): item is string => typeof item === "string" && isAllowedPath(item))
    : [];

  for (const tag of tags) {
    revalidateTag(tag);
  }
  for (const path of paths) {
    revalidatePath(path);
  }

  return NextResponse.json({ revalidated: true, tags, paths });
}
