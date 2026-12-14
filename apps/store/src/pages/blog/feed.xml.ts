import { publishedArticles } from "../../lib/guides";
import { SITE, siteUrl } from "../../lib/shop";
import { xmlText as xml } from "../../lib/seo";

const items = publishedArticles.slice(0, 30).map(({ post: p, path, description }) => {
  const canonical = siteUrl(path);
  const date = new Date(p.date);
  return `<item><title>${xml(p.title)}</title><link>${xml(canonical)}</link><guid>${xml(canonical)}</guid>
    <description>${xml(description)}</description>
    ${Number.isNaN(date.getTime()) ? "" : `<pubDate>${date.toUTCString()}</pubDate>`}</item>`;
});
export const GET = () => new Response(
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>
    <title>${xml(SITE.name)} Blog</title><link>${xml(siteUrl("/blog/"))}</link>
    <description>${xml(SITE.description)}</description>${items.join("")}</channel></rss>`,
  { headers: { "Content-Type": "application/xml; charset=utf-8" } },
);
