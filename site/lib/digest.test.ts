import { describe, expect, it } from "vitest";
import { pageLabel, promoCount } from "@/lib/digest";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const items = [
  makeItem({ slug: "kermes-oak", nameHe: "אלון מצוי", promo: { percent: 10 } }),
  makeItem({ slug: "drip", kind: "product", nameHe: "ערכת טפטוף", categorySlug: "השקיה" }),
  makeItem({ slug: "old", nameHe: "ישן", promo: { percent: 20, endsOn: "2026-09-01" } }),
  makeItem({ slug: "gone", nameHe: "אזל", availability: "sold", promo: { percent: 20 } }),
];
const cats = [makeCategory(), makeCategory({ slug: "השקיה", nameHe: "השקיה ומצעים", kind: "product" })];

describe("weekly digest helpers", () => {
  it("names the pages the owner knows, including product pages", () => {
    expect(pageLabel("/", items, cats)).toBe("דף הבית");
    expect(pageLabel("/catalog", items, cats)).toBe("הקטלוג");
    expect(pageLabel("/tree/kermes-oak", items, cats)).toBe("אלון מצוי");
    expect(pageLabel("/product/drip", items, cats)).toBe("ערכת טפטוף");
    expect(pageLabel(`/catalog/${encodeURIComponent("השקיה")}`, items, cats)).toBe("השקיה ומצעים");
    expect(pageLabel("/tree/unknown", items, cats)).toBe("/tree/unknown");
  });
  it("counts running promos on items you can buy", () => {
    expect(promoCount(items, "2026-10-01")).toBe(1);
  });
});
