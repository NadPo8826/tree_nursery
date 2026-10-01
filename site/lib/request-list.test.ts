import { describe, expect, it } from "vitest";
import { addEntry, migrateLegacyList, parseList, removeEntry, setEntryQty } from "@/lib/request-list";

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
