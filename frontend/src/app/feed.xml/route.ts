import { fetchServerNotes } from "@/lib/server-api";
import { formatDepartment } from "@/lib/format";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function GET() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const notes = (await fetchServerNotes({ sort: "newest", limit: 50, offset: 0 })) ?? [];

  const itemsXml = notes
    .map((note) => {
      const link = `${siteUrl}/notes/${encodeURIComponent(note.slug)}`;
      const pubDate = note.published_at ? new Date(note.published_at).toUTCString() : "";
      const summaryParts = [
        `${note.film_title}${note.film_year ? ` (${note.film_year})` : ""}`,
        formatDepartment(note.department),
        note.source_name ? `Source: ${note.source_name}` : null,
      ].filter(Boolean);
      return [
        "    <item>",
        `      <title>${escapeXml(note.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <description>${escapeXml(`${summaryParts.join(" · ")} — ${note.problem}`)}</description>`,
        `      <category>${escapeXml(formatDepartment(note.department))}</category>`,
        pubDate ? `      <pubDate>${escapeXml(pubDate)}</pubDate>` : "",
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Cinerata — Scene Notes</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>Production notes from real sets, linked to original interviews and sources.</description>
    <language>en-us</language>
    <atom:link href="${escapeXml(`${siteUrl}/feed.xml`)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
