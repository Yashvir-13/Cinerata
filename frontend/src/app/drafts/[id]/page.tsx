import { DraftDetailClient } from "@/components/draft-detail-client";

export const metadata = {
  title: "Draft Review",
};

export default async function DraftDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DraftDetailClient id={id} />;
}
