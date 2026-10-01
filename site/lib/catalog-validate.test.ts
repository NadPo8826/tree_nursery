import { describe, expect, it } from "vitest";
import {
  addDays,
  cleanText,
  toCategorySlug,
  validateCategory,
  validateItem,
} from "@/lib/catalog-validate";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const TODAY = "2026-10-15";

describe("cleanText", () => {
  it("strips control characters and bidi overrides/isolates, keeps LRM/RLM", () => {
    expect(cleanText("א‮ב⁦ג\u0007ד")).toBe("אבגד");
    expect(cleanText("‏-18%‎")).toBe("‏-18%‎");
  });
  it("normalizes to NFC and trims; single-line by default", () => {
    expect(cleanText("  é ")).toBe("é");
    expect(cleanText("שורה\nשנייה")).toBe("שורה שנייה");
    expect(cleanText("שורה\r\nשנייה", { multiline: true })).toBe("שורה\nשנייה");
  });
});

describe("toCategorySlug", () => {
  it("turns display names into valid, stable URL segments", () => {
    expect(toCategorySlug("עצי פרי והדר")).toBe("עצי-פרי-והדר");
    expect(toCategorySlug("עצי זית")).toBe("עצי-זית");
    expect(toCategorySlug('צל/נוי ״מובחר״ 🌳')).toBe("צלנוי-מובחר");
    expect(toCategorySlug("עֵץ  זַיִת")).toBe("עץ-זית");
    expect(toCategorySlug("Drip Lines")).toBe("drip-lines");
    expect(toCategorySlug("!!!")).toBe("קטגוריה");
  });
});

describe("addDays", () => {
  it("adds calendar days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-10-15", 365)).toBe("2027-10-15");
  });
});

describe("validateItem", () => {
  it("accepts a valid item and returns cleaned values", () => {
    const r = validateItem(makeItem({ nameHe: " אלון‮ מצוי " }), TODAY);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.nameHe).toBe("אלון מצוי");
  });
  it("rejects bad slugs, prices, percent and too many options", () => {
    const bad = makeItem({
      slug: "Bad Slug",
      promo: { percent: 90 },
      options: Array.from({ length: 13 }, (_, i) => ({
        id: `o${i}`,
        labelHe: "",
        specHe: "",
        price: 0,
        sort: i,
      })),
    });
    const r = validateItem(bad, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join(" ")).toMatch(/מזהה/);
      expect(r.errors.join(" ")).toMatch(/1 ל־12/);
      expect(r.errors.join(" ")).toMatch(/מחיר/);
      expect(r.errors.join(" ")).toMatch(/70/);
    }
  });
  it("removes a promo whose end date has passed, and rejects one more than a year out", () => {
    const past = validateItem(makeItem({ promo: { percent: 10, endsOn: "2026-10-14" } }), TODAY);
    expect(past.ok && past.value.promo).toBeUndefined();
    const far = validateItem(makeItem({ promo: { percent: 10, endsOn: "2027-10-16" } }), TODAY);
    expect(far.ok).toBe(false);
  });
  it("only accepts uploaded photos", () => {
    const r = validateItem(makeItem({ photos: ["/media/a-1-abc123.jpg", "https://evil.example/x.jpg"] }), TODAY);
    expect(r.ok).toBe(false);
  });
  it("forces tree-only fields off for products", () => {
    const r = validateItem(makeItem({ kind: "product", unique: true, tagCode: "214" }), TODAY);
    expect(r.ok && r.value.unique).toBe(false);
    expect(r.ok && r.value.tagCode).toBe("");
  });
});

describe("validateCategory", () => {
  it("accepts valid categories and rejects bad slugs or long intros", () => {
    expect(validateCategory(makeCategory()).ok).toBe(true);
    expect(validateCategory(makeCategory({ slug: "צל ונוי" })).ok).toBe(false);
    expect(validateCategory(makeCategory({ introHe: "א".repeat(601) })).ok).toBe(false);
  });
});
