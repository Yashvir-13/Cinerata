import type { Metadata } from "next";

import { NoteBreakdownClient } from "@/components/note-breakdown-client";
import { resolveMediaUrl } from "@/lib/format";
import { fetchServerNoteBySlug } from "@/lib/server-api";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const note = await fetchServerNoteBySlug(slug);
  if (!note) {
    return { title: "Scene Note" };
  }
  const description = note.problem.slice(0, 160);
  const coverItem =
    note.media.find((item) => item.kind === "after") ||
    note.media.find((item) => item.kind === "bts") ||
    note.media.find((item) => item.kind === "before");
  const rawCover = coverItem
    ? resolveMediaUrl(coverItem.storage_key, coverItem.preview_url)
    : note.backdrop_url || note.poster_url || undefined;
  const cover = rawCover && /^https?:\/\//i.test(rawCover) ? rawCover : undefined;

  return {
    title: `${note.title} — ${note.film_title}`,
    description,
    openGraph: {
      title: `${note.title} — ${note.film_title}`,
      description,
      images: cover ? [{ url: cover }] : undefined,
    },
  };
}

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialNote = await fetchServerNoteBySlug(slug);
  return <NoteBreakdownClient slug={slug} initialNote={initialNote} />;
}
