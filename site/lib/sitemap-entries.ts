import type { MetadataRoute } from "next";
import type { PublicCatalog } from "@/lib/public-catalog";

/** Catalog URLs for sitemap.xml — public items only, so hidden items never appear. */
export function catalogSitemapEntries(catalog: PublicCatalog, base: string): MetadataRoute.Sitemap {
  return [
    ...catalog.categories.map((c) => ({
      url: `${base}${c.href}`,
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    ...catalog.items.map((i) => ({
      url: `${base}${i.href}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
