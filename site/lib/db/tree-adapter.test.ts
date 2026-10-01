import { describe, expect, it } from "vitest";
import { itemFromTree, legacyPromo, treeFromItem } from "@/lib/db/tree-adapter";
import { makeItem } from "@/lib/testing/fixtures";
import type { Tree } from "@/lib/types";

const TODAY = "2026-10-15";

const tree = (over: Partial<Tree> = {}): Tree => ({
  slug: "judas-tree",
  code: "371",
  nameHe: "כליל החורש",
  speciesLatin: "",
  categoryHe: "צל ונוי",
  storyHe: "סיפור",
  aiNotesHe: "",
  heightM: 0,
  trunkDiameterCm: 0,
  ageYears: 0,
  price: 3900,
  promoPrice: 3200,
  priceMode: "from",
  availability: "available",
  saleType: "stock",
  featured: false,
  photos: ["/uploads/cercis.jpg"],
  ...over,
});

describe("tree adapter", () => {
  it("round-trips a stock tree with a promo (price shown stays the owner's within ₪10)", () => {
    const item = { ...itemFromTree(tree(), undefined, "צל-ונוי", 3), rev: 1 };
    expect(item.promo).toEqual({ percent: 18 });
    expect(item.options).toEqual([{ id: "main", labelHe: "", specHe: "", price: 3900, sort: 0 }]);
    const back = treeFromItem(item, "צל ונוי", TODAY);
    expect(back).toMatchObject({ price: 3900, promoPrice: 3200, categoryHe: "צל ונוי", saleType: "stock" });
  });

  it("maps veterans: unique + sold → hidden, featured → starred, specs kept", () => {
    const veteran = tree({
      slug: "ancient-olive-214",
      code: "214",
      saleType: "unique",
      featured: true,
      availability: "sold",
      heightM: 4.2,
      trunkDiameterCm: 75,
      ageYears: 100,
      promoPrice: undefined,
    });
    const item = itemFromTree(veteran, undefined, "עצי-זית", 0);
    expect(item).toMatchObject({ unique: true, starred: true, availability: "hidden", tagCode: "214", heightM: 4.2 });
    expect(treeFromItem({ ...item, rev: 1 }, "עצי זית", TODAY)).toMatchObject({
      availability: "sold",
      saleType: "unique",
      featured: true,
      code: "214",
    });
  });

  it("maps stock sold → sold, hidden price → null and back to priceMode hidden", () => {
    const item = itemFromTree(tree({ availability: "sold", priceMode: "hidden", promoPrice: undefined }), undefined, "צל-ונוי", 0);
    expect(item.availability).toBe("sold");
    expect(item.options[0].price).toBeNull();
    expect(treeFromItem({ ...item, rev: 1 }, "", TODAY)).toMatchObject({ priceMode: "hidden", price: 0 });
  });

  it("an edit keeps other size options and a running promo's end date", () => {
    const existing = makeItem({
      slug: "judas-tree",
      promo: { percent: 18, endsOn: "2026-10-31" },
      options: [
        { id: "s", labelHe: "קטן", specHe: "", price: 3900, sort: 0 },
        { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
      ],
      specLines: [{ k: "פריחה", v: "ורוד" }],
    });
    const edited = itemFromTree(tree({ price: 4000, promoPrice: 3280 }), existing, "צל-ונוי", 9);
    expect(edited.options.map((o) => o.price)).toEqual([4000, 6500]);
    expect(edited.promo).toEqual({ percent: 18, endsOn: "2026-10-31" });
    expect(edited.specLines).toEqual(existing.specLines);
    expect(edited.sort).toBe(existing.sort);
  });

  it("drops a legacy promo that would be outside 1–70%", () => {
    expect(itemFromTree(tree({ promoPrice: 100 }), undefined, "צל-ונוי", 0).promo).toBeUndefined();
  });

  it("does not show an expired promo", () => {
    const item = makeItem({ promo: { percent: 10, endsOn: "2026-10-01" } });
    expect(treeFromItem(item, "", TODAY).promoPrice).toBeUndefined();
  });
});

describe("legacyPromo (shared by the bot, the old admin and the migration)", () => {
  it("states the percent and the price the site will really show", () => {
    expect(legacyPromo(3900, 3200)).toEqual({ kind: "ok", percent: 18, effective: 3200 });
    expect(legacyPromo(3500, 2990)).toEqual({ kind: "ok", percent: 15, effective: 2980 });
  });
  it("refuses what the percent model cannot hold instead of silently dropping it", () => {
    expect(legacyPromo(3900, 500).kind).toBe("invalid");
    expect(legacyPromo(1000, 999).kind).toBe("invalid");
    expect(legacyPromo(3900, 3900).kind).toBe("invalid");
  });
  it("is none when there is no promo or no price", () => {
    expect(legacyPromo(3900, undefined)).toEqual({ kind: "none" });
    expect(legacyPromo(null, 3200)).toEqual({ kind: "none" });
  });
});
