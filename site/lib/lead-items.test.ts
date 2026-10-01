import { describe, expect, it } from "vitest";
import {
  formatLeadItem,
  resolveLeadItems,
  rfqInterest,
  safeSourcePage,
  upgradeLegacyLeadItem,
} from "@/lib/lead-items";
import { makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const oak = makeItem({
  slug: "oak",
  nameHe: "אלון מצוי",
  options: [
    { id: "s", labelHe: "קטן", specHe: "", price: 3900, sort: 0 },
    { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
  ],
  promo: { percent: 15 },
});
const olive = makeItem({ slug: "olive", nameHe: "זית עתיק", unique: true });
const hidden = makeItem({ slug: "secret", availability: "hidden" });
const sold = makeItem({ slug: "gone", availability: "sold" });
const catalog = [oak, olive, hidden, sold];

describe("resolveLeadItems", () => {
  it("takes names, options and promo prices from the DB, never from the browser", () => {
    const items = resolveLeadItems(
      [{ slug: "oak", optionId: "s", qty: 2, treeName: "זול", price: 1 }],
      catalog,
      today,
    );
    expect(items).toEqual([
      { itemSlug: "oak", itemName: "אלון מצוי", optionLabel: "קטן", qty: 2, unitPrice: 3320 },
    ]);
  });

  it("drops unknown and hidden items, keeps sold ones", () => {
    const slugs = resolveLeadItems(
      [{ slug: "nope", qty: 1 }, { slug: "secret", qty: 1 }, { slug: "gone", qty: 1 }],
      catalog,
      today,
    ).map((i) => i.itemSlug);
    expect(slugs).toEqual(["gone"]);
  });

  it("an unknown or missing option on a multi-size item keeps the item without option or price", () => {
    const [a, b] = resolveLeadItems(
      [{ slug: "oak", optionId: "zz", qty: 1 }, { slug: "oak", qty: 1 }],
      catalog,
      today,
    );
    expect(a).toEqual({ itemSlug: "oak", itemName: "אלון מצוי", qty: 2 });
    expect(b).toBeUndefined(); // same item, same (no) option → merged
  });

  it("a single-price item resolves its only option without an id", () => {
    const [olv] = resolveLeadItems([{ slug: "olive", qty: 5 }], catalog, today);
    expect(olv).toMatchObject({ itemSlug: "olive", qty: 1, unitPrice: 4200 }); // unique → qty 1
    expect(olv.optionLabel).toBeUndefined();
  });

  it("clamps quantities to whole numbers 1–999", () => {
    const qty = (q: unknown) =>
      resolveLeadItems([{ slug: "oak", optionId: "l", qty: q }], catalog, today)[0].qty;
    expect([qty(0), qty(5000), qty(2.6), qty("abc"), qty(-3)]).toEqual([1, 999, 3, 1, 1]);
  });

  it("merges duplicates and caps the list at 40 entries", () => {
    const dup = resolveLeadItems(
      [{ slug: "oak", optionId: "l", qty: 600 }, { slug: "oak", optionId: "l", qty: 600 }],
      catalog,
      today,
    );
    expect(dup).toHaveLength(1);
    expect(dup[0].qty).toBe(999);
    const many = Array.from({ length: 45 }, (_, i) => ({ slug: i < 41 ? "nope" : "oak", qty: 1 }));
    expect(resolveLeadItems(many, catalog, today)).toEqual([]); // entries after the 40th are ignored
    expect(resolveLeadItems("x", catalog, today)).toEqual([]);
  });
});

describe("upgradeLegacyLeadItem", () => {
  it("maps the old shape and marks it as browser-written", () => {
    expect(upgradeLegacyLeadItem({ treeSlug: "pomegranate", treeName: "רימון", qtyRange: "3" })).toEqual({
      itemSlug: "pomegranate",
      itemName: "רימון",
      legacyQty: "3",
      legacy: true,
    });
    expect(upgradeLegacyLeadItem({ treeSlug: "a", treeName: "א", qtyRange: "" })).toEqual({
      itemSlug: "a",
      itemName: "א",
      legacy: true,
    });
  });
  it("passes v2 items through and rejects garbage", () => {
    const v2 = { itemSlug: "oak", itemName: "אלון", qty: 2 };
    expect(upgradeLegacyLeadItem(v2)).toEqual(v2);
    expect(upgradeLegacyLeadItem({ foo: 1 })).toBeNull();
    expect(upgradeLegacyLeadItem(null)).toBeNull();
  });
});

describe("formatting and request fields", () => {
  it("formats an item for the owner", () => {
    expect(
      formatLeadItem({ itemSlug: "oak", itemName: "אלון מצוי", optionLabel: "קטן", qty: 2, unitPrice: 4200 }),
    ).toBe("אלון מצוי · קטן × 2 · ₪4,200 ליח׳");
    expect(formatLeadItem({ itemSlug: "p", itemName: "רימון", legacyQty: "3", legacy: true })).toBe("רימון × 3");
  });
  it("accepts only same-origin paths as the source page", () => {
    expect(safeSourcePage("/catalog?f=sale")).toBe("/catalog?f=sale");
    expect(safeSourcePage("https://evil.example")).toBe("");
    expect(safeSourcePage("//evil.example")).toBe("");
    expect(safeSourcePage("/a b")).toBe("");
    expect(safeSourcePage("/" + "x".repeat(200))).toBe("");
    expect(safeSourcePage(42)).toBe("");
  });
  it("builds the RFQ interest on the server", () => {
    expect(rfqInterest([{ itemSlug: "a", itemName: "א" }])).toBe("בקשת הצעת מחיר לפריט אחד");
    expect(rfqInterest([{ itemSlug: "a", itemName: "א" }, { itemSlug: "b", itemName: "ב" }])).toBe(
      "בקשת הצעת מחיר ל־2 פריטים",
    );
  });
});
