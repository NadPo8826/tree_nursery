import { describe, expect, it } from "vitest";
import {
  buildPublicCatalog,
  catalogHref,
  catalogShelves,
  categoryMembers,
  filterItems,
  parseCatalogQuery,
  toPublicItem,
} from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const ctx = { showPrices: true, today, categoryName: "צל ונוי" };
const cats = [
  makeCategory({ slug: "צל-ונוי", nameHe: "צל ונוי", sort: 1 }),
  makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 2 }),
  makeCategory({ slug: "ריקה", nameHe: "ריקה", sort: 3 }),
];
const oak = makeItem({ slug: "oak", nameHe: "אלון מצוי", speciesLatin: "Quercus calliprinos", promo: { percent: 10, endsOn: "2026-10-31" } });
const olive = makeItem({ slug: "olive", nameHe: "זית עתיק", unique: true, starred: true });
const drip = makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה", nameHe: "ערכת טפטוף" });
const secret = makeItem({ slug: "secret", nameHe: "סוד", availability: "hidden" });
const all = [oak, olive, drip, secret];

describe("toPublicItem", () => {
  it("never exposes hidden items, AI notes or the revision", () => {
    expect(toPublicItem(secret, ctx)).toBeNull();
    const pub = toPublicItem({ ...oak, aiNotesHe: "פנימי" }, ctx)!;
    expect(JSON.stringify(pub)).not.toContain("פנימי");
    expect(pub).not.toHaveProperty("rev");
    expect(pub).not.toHaveProperty("aiNotesHe");
  });
  it("applies an active promo and shows the original as 'was'", () => {
    const pub = toPublicItem(oak, ctx)!;
    expect(pub.options[0]).toMatchObject({ price: 3780, was: 4200 });
    expect(pub.promo).toEqual({ percent: 10, endsOn: "2026-10-31" });
    expect(pub.priceFrom).toEqual({ min: 3780, max: 3780 });
    expect(pub.href).toBe("/tree/oak");
  });
  it("drops an expired promo", () => {
    const pub = toPublicItem(oak, { ...ctx, today: "2026-11-01" })!;
    expect(pub.promo).toBeNull();
    expect(pub.options[0]).toMatchObject({ price: 4200, was: null });
  });
  it("hides every price when showPrices is off", () => {
    const pub = toPublicItem(oak, { ...ctx, showPrices: false })!;
    expect(pub.options[0]).toMatchObject({ price: null, was: null });
    expect(pub.priceFrom).toBeNull();
    expect(pub.promo).toEqual({ percent: 10, endsOn: "2026-10-31" }); // badge only
  });
  it("products link to /product/", () => {
    expect(toPublicItem(drip, ctx)!.href).toBe("/product/drip");
  });
});

describe("buildPublicCatalog", () => {
  const catalog = buildPublicCatalog(all, cats, { showPrices: true }, today);
  it("lists only categories with visible members", () => {
    expect(catalog.categories.map((c) => [c.slug, c.count])).toEqual([
      ["צל-ונוי", 2],
      ["השקיה", 1],
    ]);
    expect(catalog.items.map((i) => i.slug)).not.toContain("secret");
  });
  it("deals = starred items first, then promos", () => {
    expect(catalog.deals.map((i) => i.slug)).toEqual(["olive", "oak"]);
  });
  it("one shelf per category, one-of-a-kind trees on their own category's shelf", () => {
    expect(catalogShelves(catalog).map((s) => [s.category.slug, s.items.map((i) => i.slug)])).toEqual([
      ["צל-ונוי", ["oak", "olive"]],
      ["השקיה", ["drip"]],
    ]);
  });
  it("category pages list their items", () => {
    expect(categoryMembers(catalog, "צל-ונוי").map((i) => i.slug)).toEqual(["oak", "olive"]);
    expect(categoryMembers(catalog, "אין")).toEqual([]);
  });
  it("ignores a leftover built-in category row", () => {
    const legacy = { ...makeCategory({ slug: "built-in", nameHe: "ישן", sort: 0 }), system: "veterans" } as ReturnType<typeof makeCategory>;
    const withLegacy = buildPublicCatalog(all, [legacy, ...cats], { showPrices: true }, today);
    expect(withLegacy.categories.map((c) => c.slug)).not.toContain("built-in");
    expect(withLegacy.categories[0]).not.toHaveProperty("system");
  });
});

describe("query", () => {
  it("keeps allowed filters only, and plain text ≤ 60", () => {
    const rlo = String.fromCharCode(0x202e); // right-to-left override
    expect(parseCatalogQuery({ f: ["sale", "evil"], q: `  אלון${rlo} ` })).toEqual({ q: "אלון", filters: ["sale"] });
    expect(parseCatalogQuery({ f: "star,unique,star" }).filters).toEqual(["star"]); // "unique" is no longer a filter
    expect(parseCatalogQuery({ q: "x".repeat(80) }).q).toHaveLength(60);
    expect(parseCatalogQuery({})).toEqual({ q: "", filters: [] });
  });
  it("filters combine with AND and search name, Latin name and category", () => {
    const catalog = buildPublicCatalog(all, cats, { showPrices: true }, today);
    const run = (sp: Record<string, string>) => filterItems(catalog.items, parseCatalogQuery(sp)).map((i) => i.slug);
    expect(run({ f: "sale" })).toEqual(["oak"]);
    expect(run({ f: "star" })).toEqual(["olive"]);
    expect(run({ f: "sale,star" })).toEqual([]);
    expect(run({ q: "quercus" })).toEqual(["oak"]);
    expect(run({ q: "השקיה" })).toEqual(["drip"]);
  });
  it("builds stable filter links", () => {
    expect(catalogHref("/catalog", { q: "אלון", filters: ["star", "sale"] })).toBe(
      `/catalog?f=star%2Csale&q=${encodeURIComponent("אלון")}`,
    );
    expect(catalogHref("/catalog", { q: "", filters: [] })).toBe("/catalog");
  });
});

describe("sale filter", () => {
  it("shows only items you can still buy, like the deals band", () => {
    const soldPromo = makeItem({ slug: "gone", nameHe: "נגמר", availability: "sold", promo: { percent: 20 } });
    const catalog = buildPublicCatalog([oak, soldPromo], cats, { showPrices: true }, today);
    expect(filterItems(catalog.items, parseCatalogQuery({ f: "sale" })).map((i) => i.slug)).toEqual(["oak"]);
  });
});
