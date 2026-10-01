import { describe, expect, it } from "vitest";
import {
  effectivePrice,
  hotDeals,
  isBuyable,
  isPromoActive,
  israelToday,
  priceFrom,
  roundPromo,
  veteransShelf,
} from "@/lib/catalog";
import { makeItem } from "@/lib/testing/fixtures";

const TODAY = "2026-10-15";

describe("israelToday", () => {
  it("returns the Israel calendar date, not the UTC one", () => {
    // 2026-10-31 22:30 UTC = 00:30 on Nov 1 in Israel (UTC+2 after DST ends)
    expect(israelToday(new Date("2026-10-31T22:30:00Z"))).toBe("2026-11-01");
    expect(israelToday(new Date("2026-10-31T21:59:00Z"))).toBe("2026-10-31");
  });
});

describe("isPromoActive", () => {
  it("is active for 1–70% with no end date or an end date today or later", () => {
    expect(isPromoActive(makeItem({ promo: { percent: 10 } }), TODAY)).toBe(true);
    expect(isPromoActive(makeItem({ promo: { percent: 10, endsOn: TODAY } }), TODAY)).toBe(true);
    expect(isPromoActive(makeItem({ promo: { percent: 70, endsOn: "2026-12-31" } }), TODAY)).toBe(true);
  });
  it("is inactive without a promo, after the end date, or outside 1–70", () => {
    expect(isPromoActive(makeItem(), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 10, endsOn: "2026-10-14" } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 0 } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 71 } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 12.5 } }), TODAY)).toBe(false);
  });
});

describe("roundPromo", () => {
  it("rounds to ₪10 from ₪100 up and to ₪1 below", () => {
    expect(roundPromo(3315)).toBe(3320);
    expect(roundPromo(3194)).toBe(3190);
    expect(roundPromo(95.5)).toBe(96);
    expect(roundPromo(7.2)).toBe(7);
  });
});

describe("effectivePrice", () => {
  const promo = (percent: number) => makeItem({ promo: { percent } });
  it("applies the active promo with rounding", () => {
    expect(effectivePrice({ price: 3900 }, promo(15), TODAY)).toBe(3320);
    expect(effectivePrice({ price: 2900 }, promo(10), TODAY)).toBe(2610);
  });
  it("returns the plain price without an active promo, and null stays null", () => {
    expect(effectivePrice({ price: 3900 }, makeItem(), TODAY)).toBe(3900);
    expect(effectivePrice({ price: null }, promo(15), TODAY)).toBeNull();
  });
  it("never reaches ₪0 and never exceeds the original on cheap items", () => {
    expect(effectivePrice({ price: 8 }, promo(10), TODAY)).toBe(7);
    expect(effectivePrice({ price: 4 }, promo(50), TODAY)).toBe(2);
    expect(effectivePrice({ price: 1 }, promo(70), TODAY)).toBe(1);
    expect(effectivePrice({ price: 101 }, promo(1), TODAY)).toBe(100);
    expect(effectivePrice({ price: 104 }, promo(5), TODAY)).toBe(99);
  });
});

describe("priceFrom", () => {
  it("is the min/max effective price over priced options", () => {
    const item = makeItem({
      promo: { percent: 10 },
      options: [
        { id: "s", labelHe: "קטן", specHe: "", price: 4200, sort: 0 },
        { id: "m", labelHe: "בינוני", specHe: "", price: null, sort: 1 },
        { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 2 },
      ],
    });
    expect(priceFrom(item, TODAY)).toEqual({ min: 3780, max: 5850 });
  });
  it("is null when no option has a price", () => {
    const item = makeItem({ options: [{ id: "a", labelHe: "", specHe: "", price: null, sort: 0 }] });
    expect(priceFrom(item, TODAY)).toBeNull();
  });
});

describe("hotDeals", () => {
  it("keeps buyable starred or active-promo items: starred unique, starred, then by percent", () => {
    const items = [
      makeItem({ slug: "plain" }),
      makeItem({ slug: "promo10", promo: { percent: 10 } }),
      makeItem({ slug: "promo20", promo: { percent: 20 } }),
      makeItem({ slug: "starred", starred: true }),
      makeItem({ slug: "veteran", starred: true, unique: true }),
      makeItem({ slug: "sold", starred: true, availability: "sold" }),
      makeItem({ slug: "hidden", promo: { percent: 30 }, availability: "hidden" }),
      makeItem({ slug: "expired", promo: { percent: 30, endsOn: "2026-01-01" } }),
    ];
    expect(hotDeals(items, TODAY).map((i) => i.slug)).toEqual([
      "veteran",
      "starred",
      "promo20",
      "promo10",
    ]);
    expect(hotDeals(items, TODAY, 2)).toHaveLength(2);
  });
});

describe("isBuyable / veteransShelf", () => {
  it("only available items are buyable", () => {
    expect(isBuyable(makeItem())).toBe(true);
    expect(isBuyable(makeItem({ availability: "sold" }))).toBe(false);
    expect(isBuyable(makeItem({ availability: "hidden" }))).toBe(false);
  });
  it("the veterans shelf lists unique trees that are not hidden", () => {
    const items = [
      makeItem({ slug: "a", unique: true }),
      makeItem({ slug: "b", unique: true, availability: "sold" }),
      makeItem({ slug: "c", unique: true, availability: "hidden" }),
      makeItem({ slug: "d" }),
      makeItem({ slug: "e", kind: "product", unique: true }),
    ];
    expect(veteransShelf(items).map((i) => i.slug)).toEqual(["a", "b"]);
  });
});
