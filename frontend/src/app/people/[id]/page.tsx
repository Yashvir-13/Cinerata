import type { Metadata } from "next";

import { PersonDetailClient } from "@/components/person-detail-client";
import { fetchServerPerson } from "@/lib/server-api";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const person = await fetchServerPerson(id);
  if (!person) return { title: "Crew Member" };
  return {
    title: person.name,
    description: `Credited films and scene notes featuring ${person.name}.`,
  };
}

export default async function PersonPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialPerson = await fetchServerPerson(id);
  return <PersonDetailClient id={id} initialPerson={initialPerson} />;
}
