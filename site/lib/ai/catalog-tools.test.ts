import { describe, expect, it } from "vitest";
import {
  PREVIEW_LIMIT,
  applyCatalogPlan,
  planCreateItem,
  planSetItemPhoto,
  planSetPromo,
  planSetStar,
  planUpdateItem,
  resolveItemRef,
  resolveOptionRef,
  searchForOwner,
  searchForVisitor,
} from "@/lib/ai/catalog-tools";
import { createSqliteRepo } from "@/lib/db/sqlite-store";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";
import { tempDataDirs } from "@/lib/testing/temp-db";
import type { CatalogItem } from "@/lib/types";

const t = tempDataDirs();
const today = "2026-10-01";
const cats = [makeCategory(), makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 2 })];
const oak = makeItem({
  slug: "kermes-oak",
  nameHe: "אלון מצוי",
  options: [
    { id: "s", labelHe: "קטן", specHe: "2 מ׳", price: 3900, sort: 0 },
    { id: "l", labelHe: "גדול", specHe: "4 מ׳", price: null, sort: 1 },
  ],
  aiNotesHe: "השקיה פעם בשבוע",
});
const oak2 = makeItem({ slug: "tabor-oak", nameHe: "אלון התבור" });
const secret = makeItem({ slug: "secret", nameHe: "עץ סודי", availability: "hidden" });
const items = [oak, oak2, secret];

async function seeded() {
  const repo = createSqliteRepo(t.db());
  for (const c of cats) await repo.upsertCategory(c);
  for (const i of items) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rev: _r, ...draft } = i;
    await repo.insertItem(draft);
  }
  return repo;
}

describe("references", () => {
  it("resolves by slug, exact name or a unique partial name", () => {
    expect(resolveItemRef(items, "kermes-oak")).toMatchObject({ ok: true, value: { slug: "kermes-oak" } });
    expect(resolveItemRef(items, "אלון מצוי")).toMatchObject({ ok: true, value: { slug: "kermes-oak" } });
    expect(resolveItemRef(items, "התבור")).toMatchObject({ ok: true, value: { slug: "tabor-oak" } });
  });
  it("an ambiguous name returns candidates instead of guessing", () => {
    const r = resolveItemRef(items, "אלון");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.candidates).toEqual(["אלון מצוי [kermes-oak]", "אלון התבור [tabor-oak]"]);
  });
  it("hidden items resolve only for the owner", () => {
    expect(resolveItemRef(items, "עץ סודי").ok).toBe(false);
    expect(resolveItemRef(items, "עץ סודי", { includeHidden: true }).ok).toBe(true);
  });
  it("sizes resolve by label; several sizes and no label → ask", () => {
    expect(resolveOptionRef(oak, "גדול")).toMatchObject({ ok: true, value: { id: "l" } });
    expect(resolveOptionRef(oak, undefined)).toMatchObject({ ok: false, candidates: ["קטן", "גדול"] });
    expect(resolveOptionRef(oak2, undefined)).toMatchObject({ ok: true, value: { id: "main" } });
  });
});

describe("search", () => {
  it("visitor search: no hidden items, care notes, effective prices, honest unpriced sizes", () => {
    const sale = makeItem({ slug: "judas", nameHe: "כליל החורש", promo: { percent: 10, endsOn: "2026-10-31" } });
    const out = JSON.parse(searchForVisitor([...items, sale], cats, { showPrices: true }, today, "", undefined));
    const names = out.items.map((i: { name: string }) => i.name);
    expect(names).not.toContain("עץ סודי");
    const o = out.items.find((i: { name: string }) => i.name === "אלון מצוי");
    expect(o.care_notes).toBe("השקיה פעם בשבוע");
    expect(o.sizes).toEqual([
      { label: "קטן", spec: "2 מ׳", price: 3900 },
      { label: "גדול", spec: "4 מ׳", price: null },
    ]);
    expect(out.items.find((i: { name: string }) => i.name === "כליל החורש").promo).toEqual({ percent: 10, ends: "2026-10-31" });
  });
  it("visitor search hides prices when they are off, and stays small", () => {
    const out = JSON.parse(searchForVisitor(items, cats, { showPrices: false }, today, "אלון", undefined));
    expect(out.items[0].sizes[0].price).toBeNull();
    const many = Array.from({ length: 20 }, (_, i) => makeItem({ slug: `t${i}`, nameHe: `עץ ${i}`, descriptionHe: "א".repeat(1500), aiNotesHe: "ב".repeat(1500) }));
    const big = searchForVisitor(many, cats, { showPrices: true }, today, "", undefined);
    expect(big.length).toBeLessThanOrEqual(6144);
    expect(JSON.parse(big).items.length).toBeLessThanOrEqual(8);
  });
  it("a search that only matches hidden items finds nothing for visitors", () => {
    expect(JSON.parse(searchForVisitor(items, cats, { showPrices: true }, today, "סודי", undefined)).items).toEqual([]);
  });
  it("no match → an overview of what exists (public items only) so the assistant can suggest an alternative", () => {
    const out = JSON.parse(searchForVisitor(items, cats, { showPrices: true }, today, "דקל", undefined));
    expect(out.items).toEqual([]);
    expect(out.catalog_overview.map((i: { name: string }) => i.name)).toEqual(["אלון התבור", "אלון מצוי"]); // catalog order
  });
  it("finds items by what they are (description, care notes, sizes) and by any word, best match first", () => {
    const shade = makeItem({ slug: "carob", nameHe: "חרוב מצוי", descriptionHe: "נותן צל רחב לחצר", aiNotesHe: "מתאים לגינה קטנה" });
    const olive = makeItem({ slug: "olive", nameHe: "זית סורי עתיק" });
    const all = [...items, shade, olive];
    const names = (q: string) =>
      JSON.parse(searchForVisitor(all, cats, { showPrices: true }, today, q, undefined)).items.map((i: { name: string }) => i.name);
    expect(names("צל")).toContain("חרוב מצוי");
    expect(names("גינה קטנה")).toEqual(["חרוב מצוי"]);
    expect(names("עץ זית")[0]).toBe("זית סורי עתיק");
    const out = JSON.parse(searchForVisitor(all, cats, { showPrices: true }, today, "", undefined));
    expect(out.total).toBe(4); // visible items in all (the hidden one excluded)
  });
  it("promo prices say they already include the discount, with the original price", () => {
    const sale = makeItem({ slug: "judas", nameHe: "כליל החורש", promo: { percent: 10 }, options: [{ id: "m", labelHe: "", specHe: "", price: 3900, sort: 0 }] });
    const out = JSON.parse(searchForVisitor([sale], cats, { showPrices: true }, today, "", undefined));
    expect(out.items[0].sizes[0]).toEqual({ label: "", spec: "", price: 3510, was: 3900 });
    expect(out.prices_note).toContain("כבר כולל");
  });
  it("owner search includes hidden items with raw prices and slugs", () => {
    const out = JSON.parse(searchForOwner(items, cats, today, "סודי", undefined));
    expect(out.items[0]).toMatchObject({ slug: "secret", availability: "מוסתר" });
  });
});

describe("plans never write and say everything", () => {
  it("set_promo previews every size's public price, and removal", () => {
    const p = planSetPromo(items, { item: "אלון מצוי", percent: 15, ends_on: "2026-10-31" }, today);
    expect("summaryHe" in p && p.summaryHe).toContain("קטן: ₪3,320 במקום ₪3,900");
    expect("summaryHe" in p && p.summaryHe).toContain("גדול: אין מחיר");
    expect("summaryHe" in p && p.summaryHe).toContain("עד 31.10");
    expect("resolved" in p && p.resolved).toEqual({ slug: "kermes-oak", rev: 1, promo: { percent: 15, endsOn: "2026-10-31" } });
    expect(planSetPromo(items, { item: "אלון מצוי", percent: 90 }, today)).toMatchObject({ error: expect.stringContaining("1") });
    const off = planSetPromo([{ ...oak, promo: { percent: 10 } }], { item: "kermes-oak", percent: 0 }, today);
    expect("summaryHe" in off && off.summaryHe).toContain("הסרת המבצע");
  });
  it("update_item states the old and new price of the named size", () => {
    const p = planUpdateItem(items, { item: "kermes-oak", option: "קטן", price: 3500, availability: "sold" }, today);
    expect("summaryHe" in p && p.summaryHe).toContain("קטן: ₪3,900 → ₪3,500");
    expect("summaryHe" in p && p.summaryHe).toContain("אזל");
    expect(planUpdateItem(items, { item: "kermes-oak", price: 3500 }, today)).toMatchObject({ candidates: ["קטן", "גדול"] });
    expect(planUpdateItem(items, { item: "kermes-oak" }, today)).toMatchObject({ error: expect.any(String) });
  });
  it("update_item changes several sizes in one preview (one approval)", () => {
    const p = planUpdateItem(items, { item: "kermes-oak", prices: [{ option: "קטן", price: 3500 }, { option: "גדול", price: 6000 }] }, today);
    expect("summaryHe" in p && p.summaryHe).toContain("קטן: ₪3,900 → ₪3,500");
    expect("summaryHe" in p && p.summaryHe).toContain("גדול: אין מחיר → ₪6,000");
    expect("resolved" in p && p.resolved.prices).toEqual([
      { optionId: "s", price: 3500 },
      { optionId: "l", price: 6000 },
    ]);
  });
  it("set_star refuses a no-op", () => {
    expect(planSetStar(items, { item: "kermes-oak", on: true })).toMatchObject({ resolved: { slug: "kermes-oak", starred: true } });
    expect(planSetStar(items, { item: "kermes-oak", on: false })).toMatchObject({ error: expect.any(String) });
  });
  it("create_item needs an existing category, generates the slug, and shows every field in full", () => {
    const input = {
      kind: "product", name: "ערכת טפטוף", category: "השקיה",
      options: [{ label: "קטן", spec: "טבעת 1 מ׳", price: 180 }, { label: "גדול", price: 290 }],
      description: "טבעת טפטוף כפולה עם ווסת לחץ.", ai_notes: "מתאים לעצים עד 4 מ׳.",
    };
    const p = planCreateItem(items, cats, input, today);
    expect("resolved" in p && p.resolved.item.slug).toBe("item");
    expect("summaryHe" in p && p.summaryHe).toContain("טבעת טפטוף כפולה עם ווסת לחץ.");
    expect("summaryHe" in p && p.summaryHe).toContain("מתאים לעצים עד 4 מ׳.");
    expect("summaryHe" in p && p.summaryHe).toContain("גדול: ₪290");
    // a product is offered product categories only
    expect(planCreateItem(items, cats, { ...input, category: "אין כזו" }, today)).toMatchObject({ candidates: ["השקיה"] });
    const huge = planCreateItem(items, cats, { ...input, description: "א".repeat(1500), ai_notes: "ב".repeat(1500), options: Array.from({ length: 12 }, (_, i) => ({ label: `גודל ${i}`, spec: "מ".repeat(80), price: 100 })) }, today);
    expect(huge).toMatchObject({ error: expect.stringContaining("/admin") });
    expect(PREVIEW_LIMIT).toBe(3500);
  });
  it("set_item_photo accepts only uploaded photos", () => {
    expect(planSetItemPhoto(items, { item: "kermes-oak", photo_url: "https://evil/x.jpg" })).toMatchObject({ error: expect.any(String) });
    expect(planSetItemPhoto(items, { item: "kermes-oak", photo_url: "/media/a.jpg" })).toMatchObject({ resolved: { slug: "kermes-oak", replace: true } });
  });
});

describe("apply", () => {
  it("writes the planned change when nothing moved, and refuses after a concurrent edit", async () => {
    const repo = await seeded();
    const now = await repo.getItems();
    const plan = planSetPromo(now, { item: "kermes-oak", percent: 15 }, today);
    if (!("resolved" in plan)) throw new Error("plan failed");
    const first = await applyCatalogPlan("set_promo", plan.resolved, repo, today);
    expect(first.changed).toBe(true);
    expect((await repo.getItem("kermes-oak"))?.promo).toEqual({ percent: 15 });

    const stale = planSetStar(await repo.getItems(), { item: "kermes-oak", on: true });
    if (!("resolved" in stale)) throw new Error("plan failed");
    const current = (await repo.getItem("kermes-oak")) as CatalogItem;
    await repo.updateItem({ ...current, nameHe: "אלון מצוי (עודכן)" }); // someone saved in admin
    const refused = await applyCatalogPlan("set_star", stale.resolved, repo, today);
    expect(refused).toMatchObject({ changed: false, text: expect.stringContaining("השתנה בינתיים") });
    expect((await repo.getItem("kermes-oak"))?.starred).toBe(false);
  });
  it("applies a multi-size price change in one write", async () => {
    const repo = await seeded();
    const plan = planUpdateItem(await repo.getItems(), { item: "kermes-oak", prices: [{ option: "קטן", price: 3500 }, { option: "גדול", price: 6000 }] }, today);
    if (!("resolved" in plan)) throw new Error(JSON.stringify(plan));
    expect((await applyCatalogPlan("update_item", plan.resolved, repo, today)).changed).toBe(true);
    expect((await repo.getItem("kermes-oak"))?.options.map((o) => o.price)).toEqual([3500, 6000]);
  });
  it("creates a planned item", async () => {
    const repo = await seeded();
    const plan = planCreateItem(await repo.getItems(), cats, { kind: "product", name: "מצע שתילה", category: "השקיה", price: 60 }, today);
    if (!("resolved" in plan)) throw new Error(JSON.stringify(plan));
    const res = await applyCatalogPlan("create_item", plan.resolved, repo, today);
    expect(res.changed).toBe(true);
    expect((await repo.getItem("item"))?.nameHe).toBe("מצע שתילה");
  });
});
