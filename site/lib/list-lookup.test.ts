import { describe, expect, it } from "vitest";
import { lookupListItems } from "@/lib/list-lookup";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const catalog = buildPublicCatalog(
  [makeItem({ slug: "oak" }), makeItem({ slug: "secret", availability: "hidden" }), makeItem({ slug: "gone", availability: "sold" })],
  [makeCategory()],
  { showPrices: false },
  "2026-10-01",
);

describe("lookupListItems", () => {
  it("returns public views for known visible slugs only, without prices when they are off", () => {
    const items = lookupListItems(["oak", "secret", "gone", "nope", 5], catalog);
    expect(items.map((i) => [i.slug, i.available])).toEqual([["oak", true], ["gone", false]]);
    expect(items[0].options[0].price).toBeNull();
  });
  it("ignores non-arrays and caps at 40", () => {
    expect(lookupListItems("oak", catalog)).toEqual([]);
    expect(lookupListItems(Array(60).fill("oak"), catalog)).toHaveLength(1);
  });
});

describe("lookupListItems input cap", () => {
  it("looks only at the first 40 raw entries", () => {
    expect(lookupListItems([...Array(40).fill(5), "oak"], catalog)).toEqual([]);
  });
});
