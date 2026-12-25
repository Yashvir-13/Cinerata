import type { Metadata } from "next";

import { FilmDetailClient } from "@/components/film-detail-client";
import { fetchServerFilm } from "@/lib/server-api";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const film = await fetchServerFilm(id);
  if (!film) return { title: "Film" };
  return {
    title: `${film.title}${film.year ? ` (${film.year})` : ""}`,
    description: `Scene notes and crew credits for ${film.title}.`,
  };
}

export default async function FilmPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialFilm = await fetchServerFilm(id);
  return <FilmDetailClient id={id} initialFilm={initialFilm} />;
}
