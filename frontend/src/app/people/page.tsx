import type { Metadata } from "next";

import { PeopleDirectoryClient } from "@/components/people-directory-client";
import { fetchServerPeople } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Crew — Cinerata",
  description: "Credited filmmakers and department heads across Cinerata Scene Notes.",
};

export default async function PeoplePage() {
  const initialPeople = await fetchServerPeople();
  return <PeopleDirectoryClient initialPeople={initialPeople} />;
}
