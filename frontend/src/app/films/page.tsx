import type { Metadata } from "next";

import { FilmsDirectoryClient } from "@/components/films-directory-client";
import { fetchServerFilms } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Films — Cinerata",
  description: "Films with verified Scene Notes and crew credits on Cinerata.",
};

export default async function FilmsPage() {
  const initialFilms = await fetchServerFilms();
  return <FilmsDirectoryClient initialFilms={initialFilms} />;
}
