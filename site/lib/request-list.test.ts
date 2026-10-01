import { describe, expect, it } from "vitest";
import {
  addEntry,
  cardAddAction,
  migrateLegacyList,
  parseList,
  reconcileList,
  removeEntry,
  selectionKey,
  setEntryQty,
} from "@/lib/request-list";

describe("parseList", () => {
  it("keeps only well-formed entries, clamps qty, caps at 40", () => {
    const raw = JSON.stringify([
      { slug: "oak", optionId: "s", qty: 2 },
      { slug: "BAD SLUG", optionId: null, qty: 1 },
      { slug: "olive", optionId: null, qty: 5000, phone: "050" },
      { slug: "x", optionId: 7, qty: 1 },
      "junk",
    ]);
    expect(parseList(raw)).toEqual([
      { slug: "oak", optionId: "s", qty: 2 },
      { slug: "olive", optionId: null, qty: 999 },
    ]);
    const many = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ slug: `t${i}`, optionId: null, qty: 1 })));
    expect(parseList(many)).toHaveLength(40);
    expect(parseList("{not json")).toEqual([]);
    expect(parseList(null)).toEqual([]);
  });
});

describe("migrateLegacyList", () => {
  it("maps rfq-v2 {slug, qty} to entries without an option", () => {
    expect(migrateLegacyList(JSON.stringify([{ slug: "oak", qty: 3 }, { slug: "", qty: 1 }]))).toEqual([
      { slug: "oak", optionId: null, qty: 3 },
    ]);
  });
});

describe("list edits", () => {
  const base = [{ slug: "oak", optionId: "s", qty: 2 }];
  it("adding the same item and size sums the quantity; a unique tree stays at 1", () => {
    expect(addEntry(base, { slug: "oak", optionId: "s", qty: 3 })).toEqual([{ slug: "oak", optionId: "s", qty: 5 }]);
    expect(addEntry(base, { slug: "oak", optionId: "l", qty: 1 })).toHaveLength(2);
    const once = addEntry([], { slug: "olive", optionId: null, qty: 4 }, true);
    expect(addEntry(once, { slug: "olive", optionId: null, qty: 1 }, true)).toEqual([{ slug: "olive", optionId: null, qty: 1 }]);
  });
  it("a full list ignores new entries", () => {
    const full = Array.from({ length: 40 }, (_, i) => ({ slug: `t${i}`, optionId: null, qty: 1 }));
    expect(addEntry(full, { slug: "oak", optionId: null, qty: 1 })).toHaveLength(40);
  });
  it("sets and removes by item and size", () => {
    expect(setEntryQty(base, "oak", "s", 0)).toEqual([{ slug: "oak", optionId: "s", qty: 1 }]);
    expect(removeEntry(base, "oak", "s")).toEqual([]);
    expect(removeEntry(base, "oak", "l")).toEqual(base);
  });
});

describe("reconcileList", () => {
  const view = (slug: string, optionIds: string[]) => ({ slug, options: optionIds.map((id) => ({ id })) });
  it("drops items that are gone or lost their size, and gives old entries the first size", () => {
    const list = [
      { slug: "oak", optionId: "s", qty: 2 },
      { slug: "gone", optionId: null, qty: 1 },
      { slug: "pine", optionId: "old", qty: 1 },
      { slug: "olive", optionId: null, qty: 1 },
    ];
    expect(reconcileList(list, [view("oak", ["s", "l"]), view("pine", ["a"]), view("olive", ["main", "big"])])).toEqual([
      { slug: "oak", optionId: "s", qty: 2 },
      { slug: "olive", optionId: "main", qty: 1 },
    ]);
  });
  it("returns the same list object when nothing changes", () => {
    const list = [{ slug: "oak", optionId: "s", qty: 2 }];
    expect(reconcileList(list, [view("oak", ["s"])])).toBe(list);
  });
});

describe("cardAddAction", () => {
  const one = [{ id: "main" }];
  const two = [{ id: "s" }, { id: "l" }];
  it("listed items open the list; several sizes ask first; otherwise add", () => {
    expect(cardAddAction({ unique: false, options: two }, true)).toBe("open");
    expect(cardAddAction({ unique: false, options: two }, false)).toBe("choose");
    expect(cardAddAction({ unique: false, options: one }, false)).toBe("add");
    expect(cardAddAction({ unique: true, options: two }, false)).toBe("add");
  });
});

describe("addedFor", () => {
  it("the 'added' confirmation belongs to the exact size and quantity that were added", () => {
    const key = selectionKey("s", 2);
    expect(selectionKey("s", 2)).toBe(key);
    expect(selectionKey("l", 2)).not.toBe(key);
    expect(selectionKey("s", 3)).not.toBe(key);
  });
});
