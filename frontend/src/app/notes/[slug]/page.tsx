import { NoteBreakdownClient } from "@/components/note-breakdown-client";

export default async function NoteDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <NoteBreakdownClient slug={slug} />;
}
