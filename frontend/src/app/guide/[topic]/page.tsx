import { notFound } from "next/navigation";

import { TopicLayout } from "@/components/guide/topic-layout";
import { getGuideTopicBySlug, GUIDE_TOPICS } from "@/data/guide-topics";
import { fetchServerNotes } from "@/lib/server-api";

export function generateStaticParams() {
  return GUIDE_TOPICS.map((topic) => ({ topic: topic.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ topic: string }>;
}) {
  const { topic: slug } = await params;
  const topic = getGuideTopicBySlug(slug);
  if (!topic) return { title: "Guide Topic Not Found" };
  return { title: `${topic.label} — ${topic.title}` };
}

export default async function GuideTopicPage({
  params,
}: {
  params: Promise<{ topic: string }>;
}) {
  const { topic: slug } = await params;
  const idx = GUIDE_TOPICS.findIndex((item) => item.slug === slug);
  if (idx === -1) {
    notFound();
  }

  const topic = GUIDE_TOPICS[idx];
  const prevTopic = idx > 0 ? GUIDE_TOPICS[idx - 1] : undefined;
  const nextTopic = idx < GUIDE_TOPICS.length - 1 ? GUIDE_TOPICS[idx + 1] : undefined;
  const initialNotes = await fetchServerNotes({ department: topic.department, limit: 4 });

  return (
    <TopicLayout
      topic={topic}
      prevTopic={prevTopic}
      nextTopic={nextTopic}
      initialNotes={initialNotes}
    />
  );
}
