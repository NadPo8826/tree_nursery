import { describe, expect, it } from "vitest";
import { countHe, isOnSale } from "@/lib/catalog";
import type { Tree } from "@/lib/types";

const tree = (over: Partial<Tree>): Tree => ({
  slug: "t", code: "1", nameHe: "עץ", speciesLatin: "", categoryHe: "עצי צל",
  storyHe: "", aiNotesHe: "", heightM: 0, trunkDiameterCm: 0, ageYears: 0,
  price: 1000, promoPrice: 800, priceMode: "from", availability: "available",
  saleType: "stock", featured: false, photos: [], ...over,
});

describe("isOnSale", () => {
  it("is true for an available item whose promo undercuts the price", () => {
    expect(isOnSale(tree({}))).toBe(true);
  });
  it("is false when the promo does not undercut the price", () => {
    expect(isOnSale(tree({ promoPrice: 1000 }))).toBe(false);
    expect(isOnSale(tree({ promoPrice: undefined }))).toBe(false);
  });
  it("is false for sold-out items of any sale type (deals shelf shows only buyable items)", () => {
    expect(isOnSale(tree({ availability: "sold", saleType: "unique" }))).toBe(false);
    expect(isOnSale(tree({ availability: "sold", saleType: "stock" }))).toBe(false);
  });
});

describe("countHe", () => {
  it("uses the singular phrase for one and a number + plural otherwise", () => {
    expect(countHe(1, "זן אחד", "זנים")).toBe("זן אחד");
    expect(countHe(3, "זן אחד", "זנים")).toBe("3 זנים");
    expect(countHe(0, "זן אחד", "זנים")).toBe("0 זנים");
  });
});
