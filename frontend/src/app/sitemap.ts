import type { MetadataRoute } from "next";

import { GUIDE_TOPICS } from "@/data/guide-topics";
import { fetchServerFilms, fetchServerNotes, fetchServerPeople } from "@/lib/server-api";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const [notes, films, people] = await Promise.all([
    fetchServerNotes({ limit: 100 }),
    fetchServerFilms(),
    fetchServerPeople(),
  ]);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: siteUrl, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/films`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${siteUrl}/people`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${siteUrl}/guide`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/guide/standards`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/submit`, changeFrequency: "monthly", priority: 0.5 },
  ];

  const guideRoutes: MetadataRoute.Sitemap = GUIDE_TOPICS.map((t) => ({
    url: `${siteUrl}/guide/${t.slug}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const noteRoutes: MetadataRoute.Sitemap = (notes ?? []).map((n) => ({
    url: `${siteUrl}/notes/${encodeURIComponent(n.slug)}`,
    lastModified: n.published_at ? new Date(n.published_at) : undefined,
    changeFrequency: "monthly",
    priority: 0.9,
  }));

  const filmRoutes: MetadataRoute.Sitemap = (films ?? []).map((f) => ({
    url: `${siteUrl}/films/${encodeURIComponent(f.id)}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const personRoutes: MetadataRoute.Sitemap = (people ?? []).map((p) => ({
    url: `${siteUrl}/people/${encodeURIComponent(p.id)}`,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [...staticRoutes, ...guideRoutes, ...noteRoutes, ...filmRoutes, ...personRoutes];
}
