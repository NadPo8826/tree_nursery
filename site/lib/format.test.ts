import { describe, expect, it } from "vitest";
import { formatIls, itemSubline, promoBadge } from "@/lib/format";

describe("formatIls", () => {
  it("groups thousands the same way on server and client", () => {
    expect(formatIls(24000)).toBe("₪24,000");
    expect(formatIls(950)).toBe("₪950");
    expect(formatIls(1250000)).toBe("₪1,250,000");
  });
});

describe("promoBadge", () => {
  it("shows the percent and, when set, the inclusive end date as d.m", () => {
    expect(promoBadge({ percent: 18 })).toBe("-18%");
    expect(promoBadge({ percent: 10, endsOn: "2026-10-31" })).toBe("-10% · עד 31.10");
    expect(promoBadge({ percent: 5, endsOn: "2027-01-05" })).toBe("-5% · עד 5.1");
  });
});

describe("itemSubline", () => {
  const base = { unique: false, options: [{ specHe: "" }], heightM: undefined, ageYears: undefined };
  it("a unique tree shows height and age", () => {
    expect(itemSubline({ ...base, unique: true, heightM: 4.2, ageYears: 100 })).toBe("4.2 מ׳ · ~100 שנה");
  });
  it("several sizes show the count; one size shows its spec", () => {
    expect(itemSubline({ ...base, options: [{ specHe: "" }, { specHe: "" }, { specHe: "" }] })).toBe("3 גדלים");
    expect(itemSubline({ ...base, options: [{ specHe: "שק 50 ל׳" }] })).toBe("שק 50 ל׳");
    expect(itemSubline(base)).toBe("");
  });
});
