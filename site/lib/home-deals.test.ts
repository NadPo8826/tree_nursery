import { describe, expect, it } from "vitest";
import { dealPrice, hasPromoDeal, homeDeals, storyFigure } from "@/lib/home-deals";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const build = (items: ReturnType<typeof makeItem>[], showPrices = true) =>
  buildPublicCatalog(items, [makeCategory()], { showPrices }, today);

const olive = makeItem({ slug: "olive", nameHe: "זית", unique: true, starred: true, ageYears: 100, heightM: 4.2 });
const judas = makeItem({ slug: "judas", nameHe: "כליל", promo: { percent: 18, endsOn: "2026-10-31" }, options: [{ id: "m", labelHe: "", specHe: "", price: 3900, sort: 0 }] });
const star = makeItem({ slug: "star", nameHe: "אלון", starred: true });

describe("homeDeals", () => {
  it("lifts the first starred tree with a story figure into the story card", () => {
    const { story, cards } = homeDeals(build([olive, judas, star]).deals);
    expect(story?.slug).toBe("olive");
    expect(cards.map((c) => c.slug)).toEqual(["star", "judas"]);
  });
  it("a starred stock tree with a height qualifies; a starred item with nothing to tell stays a card", () => {
    const tall = makeItem({ slug: "tall", nameHe: "ברוש", starred: true, heightM: 6 });
    expect(homeDeals(build([star, tall]).deals).story?.slug).toBe("tall");
    expect(homeDeals(build([star]).deals).story).toBeNull();
  });
  it("without a starred tree every deal is a card", () => {
    const { story, cards } = homeDeals(build([judas, star]).deals);
    expect(story).toBeNull();
    expect(cards).toHaveLength(2);
  });
});

describe("dealPrice", () => {
  it("gives price, original and saving for a promo", () => {
    const item = build([judas]).items[0];
    expect(dealPrice(item)).toEqual({ price: 3200, was: 3900, save: 700 });
  });
  it("a starred item without promo has no saving; prices off → null", () => {
    expect(dealPrice(build([star]).items[0])).toEqual({ price: 4200, was: null, save: null });
    expect(dealPrice(build([judas], false).items[0])).toBeNull();
  });
});

describe("storyFigure and links", () => {
  it("prefers age, falls back to height, else nothing", () => {
    expect(storyFigure(build([olive]).items[0])).toEqual({ value: "~100", label: "שנה בשורות של מישהו" });
    const tall = makeItem({ slug: "t", unique: true, starred: true, heightM: 6 });
    expect(storyFigure(build([tall]).items[0])).toEqual({ value: "6", label: "מטר של עץ בוגר" });
    expect(storyFigure(build([makeItem({ slug: "x", unique: true })]).items[0])).toBeNull();
  });
  it("knows whether any deal is an actual promo", () => {
    expect(hasPromoDeal(build([star]).deals)).toBe(false);
    expect(hasPromoDeal(build([star, judas]).deals)).toBe(true);
  });
});
