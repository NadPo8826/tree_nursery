import { describe, expect, it } from "vitest";
import {
  attentionReasons,
  editorPromoState,
  filterAdminItems,
  newOptionId,
  parseItemForm,
  promoPreview,
  suggestItemSlug,
} from "@/lib/admin-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe("parseItemForm", () => {
  it("reads every field, JSON arrays and switches", () => {
    const item = parseItemForm(
      form({
        slug: "oak", rev: "3", kind: "tree", nameHe: "אלון", categorySlug: "צל-ונוי", speciesLatin: "Quercus",
        descriptionHe: "תיאור", aiNotesHe: "השקיה", unique: "on", tagCode: "12", heightM: "4.5", trunkDiameterCm: "",
        ageYears: "30", rootBallWeightKg: "", requirementsHe: "שמש", starred: "on", availability: "available", sort: "2",
        promoPercent: "15", promoEndsOn: "2026-10-31",
        options: JSON.stringify([{ id: "s", labelHe: "קטן", specHe: "", price: 4200, sort: 0 }]),
        specLines: JSON.stringify([{ k: "ספיקה", v: "8 ל׳" }]),
        photos: JSON.stringify(["/media/a.jpg"]),
      }),
    );
    expect(item).toMatchObject({
      slug: "oak", rev: 3, unique: true, starred: true, heightM: 4.5, ageYears: 30, sort: 2,
      promo: { percent: 15, endsOn: "2026-10-31" }, options: [{ id: "s", price: 4200 }], photos: ["/media/a.jpg"],
    });
    expect(item.trunkDiameterCm).toBeUndefined();
  });
  it("no promo percent → no promo; broken JSON → empty lists (validation reports them)", () => {
    const item = parseItemForm(form({ slug: "x", promoPercent: "", options: "{bad", photos: "", specLines: "" }));
    expect(item.promo).toBeUndefined();
    expect(item.options).toEqual([]);
    expect(item.photos).toEqual([]);
    expect(item.rev).toBe(0);
  });
});

describe("suggestItemSlug", () => {
  it("uses the Latin name, else a neutral base, and never collides", () => {
    expect(suggestItemSlug("אלון", "Quercus calliprinos", new Set())).toBe("quercus-calliprinos");
    expect(suggestItemSlug("אלון", "Quercus calliprinos", new Set(["quercus-calliprinos"]))).toBe("quercus-calliprinos-2");
    expect(suggestItemSlug("ערכת טפטוף", "", new Set())).toBe("item");
    expect(suggestItemSlug("ערכת טפטוף", "", new Set(["item", "item-2"]))).toBe("item-3");
    expect(suggestItemSlug("x", "A".repeat(80), new Set()).length).toBeLessThanOrEqual(60);
  });
  it("option ids are short lowercase tokens", () => {
    expect(newOptionId()).toMatch(/^[a-z0-9]{8}$/);
  });
});

describe("attentionReasons", () => {
  const cat = makeCategory({ introHe: "פתיח" });
  it("flags missing photo, unpriced size, promo ending within 3 days and a category without intro", () => {
    const item = makeItem({
      photos: [],
      options: [
        { id: "a", labelHe: "קטן", specHe: "", price: 100, sort: 0 },
        { id: "b", labelHe: "גדול", specHe: "", price: null, sort: 1 },
      ],
      promo: { percent: 10, endsOn: "2026-10-03" },
    });
    expect(attentionReasons(item, makeCategory({ introHe: "" }), today)).toEqual([
      "חסרה תמונה",
      "גודל אחד בלי מחיר",
      "המבצע נגמר בעוד 2 ימים",
      "לקטגוריה אין פתיח",
    ]);
    expect(attentionReasons(makeItem({ photos: ["/media/a.jpg"] }), cat, today)).toEqual([]);
  });
  it("an expired promo is flagged for removal", () => {
    const item = makeItem({ photos: ["/media/a.jpg"], promo: { percent: 10, endsOn: "2026-09-20" } });
    expect(attentionReasons(item, cat, today)).toEqual(["המבצע הסתיים — אפשר להסיר"]);
  });
  it("hidden items never need attention", () => {
    expect(attentionReasons(makeItem({ availability: "hidden" }), cat, today)).toEqual([]);
  });
});

describe("filterAdminItems", () => {
  const cats = [makeCategory({ introHe: "יש" })];
  const items = [
    makeItem({ slug: "a", nameHe: "אלון", photos: ["/media/a.jpg"] }),
    makeItem({ slug: "b", nameHe: "זית", tagCode: "214", starred: true, photos: ["/media/b.jpg"] }),
    makeItem({ slug: "c", nameHe: "כליל", promo: { percent: 10 }, photos: [] }),
    makeItem({ slug: "d", nameHe: "רימון", availability: "sold", photos: ["/media/d.jpg"] }),
  ];
  const run = (q: string, f: Parameters<typeof filterAdminItems>[3]) =>
    filterAdminItems(items, cats, q, f, today).map((i) => i.slug);
  it("filters by tab and searches name or tag number", () => {
    expect(run("", "all")).toEqual(["a", "b", "c", "d"]);
    expect(run("", "attention")).toEqual(["c"]);
    expect(run("", "sale")).toEqual(["c"]);
    expect(run("", "star")).toEqual(["b"]);
    expect(run("", "sold")).toEqual(["d"]);
    expect(run("214", "all")).toEqual(["b"]);
    expect(run("אלו", "all")).toEqual(["a"]);
  });
});

describe("promoPreview", () => {
  it("states the public price per size", () => {
    const item = { options: [
      { id: "s", labelHe: "קטן", specHe: "", price: 4200, sort: 0 },
      { id: "l", labelHe: "", specHe: "", price: null, sort: 1 },
    ] };
    expect(promoPreview(item, 10, today)).toEqual(["קטן: ₪3,780 במקום ₪4,200", "גודל 2: אין מחיר"]);
    expect(promoPreview(item, 0, today)).toEqual([]);
  });
});

describe("editorPromoState", () => {
  it("an ended promo opens switched off, with a note — so the item can be saved", () => {
    expect(editorPromoState({ percent: 10, endsOn: "2026-09-25" }, today)).toEqual({ on: false, endedOn: "2026-09-25" });
    expect(editorPromoState({ percent: 10, endsOn: "2026-10-01" }, today)).toEqual({ on: true, endedOn: null });
    expect(editorPromoState({ percent: 10 }, today)).toEqual({ on: true, endedOn: null });
    expect(editorPromoState(undefined, today)).toEqual({ on: false, endedOn: null });
  });
});
