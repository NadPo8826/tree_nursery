import type { MetadataRoute } from "next";
import { repo } from "@/lib/db";
import { getPublicCatalog } from "@/lib/catalog-data";
import { siteUrl } from "@/lib/seo";
import { catalogSitemapEntries } from "@/lib/sitemap-entries";

const BASE = siteUrl();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [catalog, guides] = await Promise.all([getPublicCatalog(), repo.getGuides()]);

  const statics = ["", "/catalog", "/about", "/process", "/projects", "/guides", "/visit", "/pro", "/accessibility"];

  return [
    ...statics.map((path) => ({
      url: `${BASE}${path}`,
      changeFrequency: "weekly" as const,
      priority: path === "" ? 1 : 0.8,
    })),
    ...catalogSitemapEntries(catalog, BASE),
    ...guides
      .filter((g) => g.published)
      .map((g) => ({
        url: `${BASE}/guides/${g.slug}`,
        changeFrequency: "monthly" as const,
        priority: 0.6,
      })),
  ];
}
