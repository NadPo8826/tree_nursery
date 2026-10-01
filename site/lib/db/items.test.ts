import { describe, expect, it } from "vitest";
import {
  CategoryInUseError,
  createItemRepo,
  ItemConflictError,
  NotFoundError,
} from "@/lib/db/items";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

function setup() {
  const db = t.db();
  const repo = createItemRepo(db);
  repo.upsertCategory(makeCategory());
  return { db, repo };
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { rev: _rev, ...draft } = makeItem();

describe("items", () => {
  it("inserts and reads back an item with options and rev 1", () => {
    const { repo } = setup();
    const saved = repo.insertItem({ ...draft, promo: { percent: 10, endsOn: "2026-10-31" } });
    expect(saved).toEqual({ ...makeItem({ promo: { percent: 10, endsOn: "2026-10-31" } }), rev: 1 });
    expect(repo.getItem("nope")).toBeUndefined();
  });

  it("lists by sort then name, with options in order", () => {
    const { repo } = setup();
    repo.insertItem({ ...draft, slug: "b", nameHe: "בבב", sort: 1 });
    repo.insertItem({
      ...draft,
      slug: "a",
      sort: 0,
      options: [
        { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
        { id: "s", labelHe: "קטן", specHe: "", price: 4200, sort: 0 },
      ],
    });
    const list = repo.listItems();
    expect(list.map((i) => i.slug)).toEqual(["a", "b"]);
    expect(list[0].options.map((o) => o.id)).toEqual(["s", "l"]);
  });

  it("updates with the current rev, refuses a stale rev and a missing item", () => {
    const { repo } = setup();
    const saved = repo.insertItem(draft);
    const updated = repo.updateItem({ ...saved, nameHe: "אלון ענק" });
    expect(updated.rev).toBe(2);
    expect(updated.nameHe).toBe("אלון ענק");
    expect(() => repo.updateItem({ ...saved, nameHe: "ישן" })).toThrow(ItemConflictError);
    expect(() => repo.updateItem({ ...saved, slug: "missing" })).toThrow(NotFoundError);
  });

  it("granular setters bump rev; promo can be cleared; unknown option fails", () => {
    const { repo } = setup();
    repo.insertItem(draft);
    expect(repo.setStar(draft.slug, true)).toMatchObject({ starred: true, rev: 2 });
    expect(repo.setAvailability(draft.slug, "sold")).toMatchObject({ availability: "sold", rev: 3 });
    expect(repo.setPromo(draft.slug, { percent: 15 })).toMatchObject({ promo: { percent: 15 }, rev: 4 });
    expect(repo.setPromo(draft.slug, undefined).promo).toBeUndefined();
    expect(repo.setOptionPrice(draft.slug, "main", null).options[0].price).toBeNull();
    expect(() => repo.setOptionPrice(draft.slug, "nope", 1)).toThrow(NotFoundError);
    expect(() => repo.setStar("missing", true)).toThrow(NotFoundError);
  });

  it("deleting an item removes its options", () => {
    const { db, repo } = setup();
    repo.insertItem(draft);
    repo.deleteItem(draft.slug);
    expect(db.prepare("SELECT COUNT(*) AS n FROM item_options").get()).toEqual({ n: 0 });
  });

  it("rejects an item in an unknown category and a duplicate slug", () => {
    const { repo } = setup();
    expect(() => repo.insertItem({ ...draft, categorySlug: "אין-כזו" })).toThrow();
    repo.insertItem(draft);
    expect(() => repo.insertItem(draft)).toThrow();
  });
});

describe("categories", () => {
  it("lists by sort, reorders, and refuses deleting or re-kinding a non-empty one", () => {
    const { repo } = setup();
    repo.upsertCategory(makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 0 }));
    expect(repo.listCategories().map((c) => c.slug)).toEqual(["השקיה", "צל-ונוי"]);
    repo.reorderCategories(["צל-ונוי", "השקיה"]);
    expect(repo.listCategories().map((c) => c.slug)).toEqual(["צל-ונוי", "השקיה"]);
    repo.insertItem(draft);
    expect(() => repo.deleteCategory("צל-ונוי")).toThrow(CategoryInUseError);
    expect(() => repo.upsertCategory(makeCategory({ kind: "product" }))).toThrow(CategoryInUseError);
    repo.deleteCategory("השקיה");
    expect(repo.getCategory("השקיה")).toBeUndefined();
  });
});

describe("renameCategory", () => {
  it("changes the slug and carries its items along; refuses a taken slug", () => {
    const { repo } = setup();
    repo.insertItem(draft);
    repo.upsertCategory(makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 5 }));
    repo.renameCategory("צל-ונוי", "עצי-צל");
    expect(repo.getCategory("צל-ונוי")).toBeUndefined();
    expect(repo.getCategory("עצי-צל")).toMatchObject({ nameHe: "צל ונוי", sort: 1 });
    expect(repo.getItem(draft.slug)?.categorySlug).toBe("עצי-צל");
    expect(() => repo.renameCategory("עצי-צל", "השקיה")).toThrow();
    expect(() => repo.renameCategory("אין", "חדש")).toThrow(NotFoundError);
  });
});

describe("updateCategory", () => {
  it("renames and edits in one transaction — a refused kind change leaves the slug untouched", () => {
    const { repo } = setup();
    repo.insertItem(draft);
    expect(() =>
      repo.updateCategory("צל-ונוי", makeCategory({ slug: "צל-חדש", kind: "product" })),
    ).toThrow(CategoryInUseError);
    expect(repo.getCategory("צל-ונוי")).toBeDefined();
    expect(repo.getCategory("צל-חדש")).toBeUndefined();
    expect(repo.getItem(draft.slug)?.categorySlug).toBe("צל-ונוי");
    repo.updateCategory("צל-ונוי", makeCategory({ slug: "צל-חדש", nameHe: "צל חדש", introHe: "פתיח" }));
    expect(repo.getCategory("צל-חדש")).toMatchObject({ nameHe: "צל חדש", introHe: "פתיח" });
    expect(repo.getItem(draft.slug)?.categorySlug).toBe("צל-חדש");
  });
});
