import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, findItemForRoute, itemJsonLd } from "@/lib/item-jsonld";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const items = [
  makeItem({
    slug: "oak",
    photos: ["/media/a.jpg"],
    options: [
      { id: "s", labelHe: "קטן", specHe: "", price: 3900, sort: 0 },
      { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
      { id: "x", labelHe: "ענק", specHe: "", price: null, sort: 2 },
    ],
    promo: { percent: 10, endsOn: "2026-10-31" },
  }),
  makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה" }),
];
const cats = [makeCategory(), makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 1 })];
const on = buildPublicCatalog(items, cats, { showPrices: true }, today);
const off = buildPublicCatalog(items, cats, { showPrices: false }, today);

describe("itemJsonLd", () => {
  it("aggregates priced options and carries the promo end", () => {
    const ld = itemJsonLd(on.items.find((i) => i.slug === "oak")!, "https://x.co") as Record<string, unknown> & { offers?: object; image?: string[]; itemListElement: unknown[] };
    expect(ld.offers).toMatchObject({
      "@type": "AggregateOffer",
      priceCurrency: "ILS",
      lowPrice: 3510,
      highPrice: 5850,
      offerCount: 2,
      priceValidUntil: "2026-10-31",
      availability: "https://schema.org/InStock",
    });
    expect(ld.image).toEqual(["https://x.co/media/a.jpg"]);
  });
  it("omits offers when prices are off", () => {
    expect(itemJsonLd(off.items.find((i) => i.slug === "oak")!, "https://x.co")).not.toHaveProperty("offers");
  });
  it("builds breadcrumbs with absolute URLs", () => {
    const ld = breadcrumbJsonLd([{ name: "קטלוג", path: "/catalog" }], "https://x.co") as Record<string, unknown> & { offers?: object; image?: string[]; itemListElement: unknown[] };
    expect(ld.itemListElement[0]).toEqual({ "@type": "ListItem", position: 1, name: "קטלוג", item: "https://x.co/catalog" });
  });
});

describe("findItemForRoute", () => {
  it("finds by kind, redirects a kind mismatch, and 404s unknown or malformed slugs", () => {
    expect(findItemForRoute(on, "oak", "tree")).toMatchObject({ item: { slug: "oak" } });
    expect(findItemForRoute(on, "drip", "tree")).toEqual({ redirect: "/product/drip" });
    expect(findItemForRoute(on, "oak", "product")).toEqual({ redirect: "/tree/oak" });
    expect(findItemForRoute(on, "nope", "tree")).toBeNull();
    expect(findItemForRoute(on, "%E0%A4%A", "tree")).toBeNull();
  });
});
