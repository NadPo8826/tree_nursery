import { describe, expect, it } from "vitest";
import { catalogSitemapEntries } from "@/lib/sitemap-entries";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

describe("catalogSitemapEntries", () => {
  it("lists visible categories and items, never hidden ones", () => {
    const catalog = buildPublicCatalog(
      [makeItem({ slug: "oak" }), makeItem({ slug: "secret", availability: "hidden" }), makeItem({ slug: "gone", availability: "sold" })],
      [makeCategory()],
      { showPrices: true },
      "2026-10-01",
    );
    const urls = catalogSitemapEntries(catalog, "https://x.co").map((e) => e.url);
    expect(urls).toEqual([
      `https://x.co/catalog/${encodeURIComponent("צל-ונוי")}`,
      "https://x.co/tree/oak",
      "https://x.co/tree/gone",
    ]);
  });
});
