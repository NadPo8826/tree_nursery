# Catalog v2 · Phase 1 (Storage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move all site data from the JSON file store to SQLite with the new catalog-item model, through an explicit migration, while every page renders exactly as before.

**Architecture:** `better-sqlite3` (synchronous) behind the existing async `Repo` interface. New domain types (`CatalogItem`, `Category`) live in SQLite tables; a legacy adapter maps items ⇄ the current `Tree` shape so today's UI, admin and bot keep working until phases 2–5 replace them. Migration from `.data/db.json` is a locked, verified, one-shot CLI step. Supabase is removed.

**Tech Stack:** Next.js 16.3.8 (App Router), TypeScript strict, `better-sqlite3` (pinned), Vitest 5, `tsx` (CLI runner), Node 22.

**Spec:** `docs/superpowers/specs/2026-10-01-catalog-v2-design.md` (§2 data model & rules, §3 storage, §8 security, §9 testing, §10 phase 1). Later phases (2–6) get their own plans.

## Global Constraints

- App code lives in `site/`; run all commands from `site/` unless stated.
- Node 22; `better-sqlite3` pinned to an exact version (no `^`); no other new runtime dependency. Dev-only additions: `@types/better-sqlite3`, `tsx` (exact versions).
- Data directory = `DATA_DIR` (resolved absolute) or `./.data`; DB file `nursery.db`; backups in `<dataDir>/backups`; uploads in `<dataDir>/uploads`. Nothing of this ever under `public/`.
- SQL: prepared statements with bound parameters only. The only SQL built from strings uses fixed literals in code (table names), never values.
- `next build` never writes the DB: during `NEXT_PHASE === "phase-production-build"` open read-only, or an empty in-memory DB if the file is missing.
- Production (`NODE_ENV=production`, not building) opens with `fileMustExist` and never auto-seeds. Development seeds from `data/*` only when neither `nursery.db` nor `db.json` exists.
- Migration is explicit (`npm run db:migrate`), never triggered by a request or the build.
- Phase 1 must not change any rendered page (visual parity with "before" screenshots).
- Promo rules (spec §2): percent integer 1–70; `endsOn` inclusive Israel date; `effectivePrice = min(price, max(1, roundPromo(price × (100 − p) / 100)))`, `roundPromo` = ₪10 steps for ≥ ₪100, ₪1 below. A promo whose `endsOn` is already past is **removed** on validation (never left running without an end — this is how spec §8.5 "a past date is cleared on save" is implemented).
- Text hygiene (spec §8.6): NFC; strip U+0000–U+0008, U+000B, U+000C, U+000E–U+001F, U+007F and bidi overrides/isolates U+202A–U+202E, U+2066–U+2069; keep LRM/RLM.
- Lead items keep their current shape in phase 1 (`{treeSlug, treeName, qtyRange}`); the new server-resolved shape arrives with the lead API change in phase 2.
- Deliberate phase-1 scoping vs spec §3/§8.11: clients and testimonials stay "replace the whole list" (one atomic transaction; only the admin writes them); reminders, leads, convos, logs and analytics become row operations. A missing `DATA_DIR` in production logs a loud warning instead of refusing to start (the owner runs `next start` locally today); track D sets it on the server.
- Code style: comments explain *why*, match surrounding density; Hebrew for user-facing strings; tests use explicit `import { describe, it, expect } from "vitest"`.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Hebrew category names with punctuation** (״, quotes, "/", emoji, niqqud) must still produce a valid, stable URL slug — Task 2 pins it (`toCategorySlug` test).
2. **Owner edits a price in the old admin while a promo with an end date is running** — the end date must survive and the site price must stay what the owner sees — Task 5 pins it (adapter round-trip with `endsOn`).
3. **A `db.json` from an older version missing whole collections** (no `quotes`, `clients`, `analytics`, `telegramConvos`) must migrate with defaults — Task 7 pins it.
4. **The bot adds a reminder while the cron is marking due reminders done** — the new reminder must not be lost — Task 6 pins it.
5. **Existing names/texts containing bidi overrides or control characters** must be cleaned and reported by the migration, never silently imported — Task 7 pins it.

---

### Task 1: Catalog domain types and price rules

**Files:**
- Modify: `site/lib/types.ts` (rename old `Availability` → `TreeAvailability`; add new types at the end)
- Modify: `site/lib/catalog.ts` (append rules)
- Create: `site/lib/testing/fixtures.ts`
- Test: `site/lib/catalog-rules.test.ts`

**Interfaces:**
- Produces (types, `@/lib/types`): `ItemKind`, `Availability` (`"available" | "sold" | "hidden"`), `ItemOption`, `Promo`, `CatalogItem` (with `rev: number`), `Category`; `TreeAvailability` (old union, used by `Tree`).
- Produces (functions, `@/lib/catalog`): `israelToday(now?: Date): string`, `isPromoActive(item: Pick<CatalogItem,"promo">, today: string): boolean`, `roundPromo(value: number): number`, `effectivePrice(option: Pick<ItemOption,"price">, item: Pick<CatalogItem,"promo">, today: string): number | null`, `priceFrom(item: Pick<CatalogItem,"options"|"promo">, today: string): { min: number; max: number } | null`, `isBuyable(item: Pick<CatalogItem,"availability">): boolean`, `hotDeals(items: CatalogItem[], today: string, limit?: number): CatalogItem[]`, `veteransShelf(items: CatalogItem[]): CatalogItem[]`.
- Produces (test helpers, `@/lib/testing/fixtures`): `makeItem(over?: Partial<CatalogItem>): CatalogItem`, `makeCategory(over?: Partial<Category>): Category`.

- [ ] **Step 1: Rename the old availability type and add the new types**

In `site/lib/types.ts` replace
```ts
export type Availability = "available" | "reserved" | "preorder" | "sold";
```
with
```ts
/** Legacy tree availability — removed with the Tree type in phase 6. */
export type TreeAvailability = "available" | "reserved" | "preorder" | "sold";
```
and in `interface Tree` replace `availability: Availability;` with `availability: TreeAvailability;`.

Append at the end of `site/lib/types.ts`:
```ts
/* ---- Catalog v2 (spec §2) ------------------------------------------- */

export type ItemKind = "tree" | "product";
/** במלאי / אזל / מוסתר */
export type Availability = "available" | "sold" | "hidden";

export interface ItemOption {
  id: string; // stable within the item, [a-z0-9]{1,16}
  labelHe: string; // "קטן" / "50 מ׳"; "" for single-price items
  specHe: string; // free text, e.g. "2.5 מ׳ · גוש 60 ל׳"
  price: number | null; // whole ₪; null = no price yet
  sort: number;
}

export interface Promo {
  percent: number; // 1–70
  endsOn?: string; // YYYY-MM-DD, inclusive, Israel date
}

export interface CatalogItem {
  slug: string;
  kind: ItemKind;
  categorySlug: string;
  nameHe: string;
  descriptionHe: string;
  /** Reaches visitors through the chat assistant — not private. */
  aiNotesHe: string;
  photos: string[];
  availability: Availability;
  starred: boolean; // ★ בחירת המשתלה
  sort: number;
  options: ItemOption[];
  promo?: Promo;
  specLines: { k: string; v: string }[];
  // tree-only
  speciesLatin: string;
  unique: boolean; // one-of-a-kind specimen ("דייר ותיק")
  tagCode: string;
  heightM?: number;
  trunkDiameterCm?: number;
  ageYears?: number;
  rootBallWeightKg?: number;
  requirementsHe: string;
  /** Bumped on every write — optimistic concurrency (spec §8.3). */
  rev: number;
}

export interface Category {
  slug: string;
  nameHe: string;
  kind: ItemKind;
  introHe: string;
  sort: number;
  /** Built-in: members are all unique trees; not assignable to items. */
  system?: "veterans";
}
```

- [ ] **Step 2: Create the test fixtures**

`site/lib/testing/fixtures.ts`:
```ts
import type { CatalogItem, Category } from "@/lib/types";

/** A valid stock tree; override what a test cares about. */
export function makeItem(over: Partial<CatalogItem> = {}): CatalogItem {
  return {
    slug: "kermes-oak",
    kind: "tree",
    categorySlug: "צל-ונוי",
    nameHe: "אלון מצוי",
    descriptionHe: "",
    aiNotesHe: "",
    photos: [],
    availability: "available",
    starred: false,
    sort: 0,
    options: [{ id: "main", labelHe: "", specHe: "", price: 4200, sort: 0 }],
    specLines: [],
    speciesLatin: "",
    unique: false,
    tagCode: "",
    requirementsHe: "",
    rev: 1,
    ...over,
  };
}

export function makeCategory(over: Partial<Category> = {}): Category {
  return { slug: "צל-ונוי", nameHe: "צל ונוי", kind: "tree", introHe: "", sort: 1, ...over };
}
```

- [ ] **Step 3: Write the failing tests**

`site/lib/catalog-rules.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import {
  effectivePrice,
  hotDeals,
  isBuyable,
  isPromoActive,
  israelToday,
  priceFrom,
  roundPromo,
  veteransShelf,
} from "@/lib/catalog";
import { makeItem } from "@/lib/testing/fixtures";

const TODAY = "2026-10-15";

describe("israelToday", () => {
  it("returns the Israel calendar date, not the UTC one", () => {
    // 2026-10-31 22:30 UTC = 00:30 on Nov 1 in Israel (UTC+2 after DST ends)
    expect(israelToday(new Date("2026-10-31T22:30:00Z"))).toBe("2026-11-01");
    expect(israelToday(new Date("2026-10-31T21:59:00Z"))).toBe("2026-10-31");
  });
});

describe("isPromoActive", () => {
  it("is active for 1–70% with no end date or an end date today or later", () => {
    expect(isPromoActive(makeItem({ promo: { percent: 10 } }), TODAY)).toBe(true);
    expect(isPromoActive(makeItem({ promo: { percent: 10, endsOn: TODAY } }), TODAY)).toBe(true);
    expect(isPromoActive(makeItem({ promo: { percent: 70, endsOn: "2026-12-31" } }), TODAY)).toBe(true);
  });
  it("is inactive without a promo, after the end date, or outside 1–70", () => {
    expect(isPromoActive(makeItem(), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 10, endsOn: "2026-10-14" } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 0 } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 71 } }), TODAY)).toBe(false);
    expect(isPromoActive(makeItem({ promo: { percent: 12.5 } }), TODAY)).toBe(false);
  });
});

describe("roundPromo", () => {
  it("rounds to ₪10 from ₪100 up and to ₪1 below", () => {
    expect(roundPromo(3315)).toBe(3320);
    expect(roundPromo(3194)).toBe(3190);
    expect(roundPromo(95.5)).toBe(96);
    expect(roundPromo(7.2)).toBe(7);
  });
});

describe("effectivePrice", () => {
  const promo = (percent: number) => makeItem({ promo: { percent } });
  it("applies the active promo with rounding", () => {
    expect(effectivePrice({ price: 3900 }, promo(15), TODAY)).toBe(3320);
    expect(effectivePrice({ price: 2900 }, promo(10), TODAY)).toBe(2610);
  });
  it("returns the plain price without an active promo, and null stays null", () => {
    expect(effectivePrice({ price: 3900 }, makeItem(), TODAY)).toBe(3900);
    expect(effectivePrice({ price: null }, promo(15), TODAY)).toBeNull();
  });
  it("never reaches ₪0 and never exceeds the original on cheap items", () => {
    expect(effectivePrice({ price: 8 }, promo(10), TODAY)).toBe(7);
    expect(effectivePrice({ price: 4 }, promo(50), TODAY)).toBe(2);
    expect(effectivePrice({ price: 1 }, promo(70), TODAY)).toBe(1);
    expect(effectivePrice({ price: 101 }, promo(1), TODAY)).toBe(100);
    expect(effectivePrice({ price: 104 }, promo(5), TODAY)).toBe(99);
  });
});

describe("priceFrom", () => {
  it("is the min/max effective price over priced options", () => {
    const item = makeItem({
      promo: { percent: 10 },
      options: [
        { id: "s", labelHe: "קטן", specHe: "", price: 4200, sort: 0 },
        { id: "m", labelHe: "בינוני", specHe: "", price: null, sort: 1 },
        { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 2 },
      ],
    });
    expect(priceFrom(item, TODAY)).toEqual({ min: 3780, max: 5850 });
  });
  it("is null when no option has a price", () => {
    const item = makeItem({ options: [{ id: "a", labelHe: "", specHe: "", price: null, sort: 0 }] });
    expect(priceFrom(item, TODAY)).toBeNull();
  });
});

describe("hotDeals", () => {
  it("keeps buyable starred or active-promo items: starred unique, starred, then by percent", () => {
    const items = [
      makeItem({ slug: "plain" }),
      makeItem({ slug: "promo10", promo: { percent: 10 } }),
      makeItem({ slug: "promo20", promo: { percent: 20 } }),
      makeItem({ slug: "starred", starred: true }),
      makeItem({ slug: "veteran", starred: true, unique: true }),
      makeItem({ slug: "sold", starred: true, availability: "sold" }),
      makeItem({ slug: "hidden", promo: { percent: 30 }, availability: "hidden" }),
      makeItem({ slug: "expired", promo: { percent: 30, endsOn: "2026-01-01" } }),
    ];
    expect(hotDeals(items, TODAY).map((i) => i.slug)).toEqual([
      "veteran",
      "starred",
      "promo20",
      "promo10",
    ]);
    expect(hotDeals(items, TODAY, 2)).toHaveLength(2);
  });
});

describe("isBuyable / veteransShelf", () => {
  it("only available items are buyable", () => {
    expect(isBuyable(makeItem())).toBe(true);
    expect(isBuyable(makeItem({ availability: "sold" }))).toBe(false);
    expect(isBuyable(makeItem({ availability: "hidden" }))).toBe(false);
  });
  it("the veterans shelf lists unique trees that are not hidden", () => {
    const items = [
      makeItem({ slug: "a", unique: true }),
      makeItem({ slug: "b", unique: true, availability: "sold" }),
      makeItem({ slug: "c", unique: true, availability: "hidden" }),
      makeItem({ slug: "d" }),
      makeItem({ slug: "e", kind: "product", unique: true }),
    ];
    expect(veteransShelf(items).map((i) => i.slug)).toEqual(["a", "b"]);
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npx vitest run lib/catalog-rules.test.ts`
Expected: FAIL — `israelToday` (and the others) are not exported from `@/lib/catalog`.

- [ ] **Step 5: Implement the rules**

Append to `site/lib/catalog.ts` (and add `CatalogItem, ItemOption` to its type import: `import type { CatalogItem, ItemOption, Tree } from "@/lib/types";`):
```ts
/* ---- Catalog v2 rules (spec §2) --------------------------------------- */

/** Today's date in Israel (YYYY-MM-DD) — the only clock the promo rules use. */
export function israelToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
}

export function isPromoActive(item: Pick<CatalogItem, "promo">, today: string): boolean {
  const p = item.promo;
  if (!p || !Number.isInteger(p.percent) || p.percent < 1 || p.percent > 70) return false;
  return !p.endsOn || today <= p.endsOn;
}

/** ₪10 steps from ₪100 up, ₪1 below — so cheap items never collapse to ₪0. */
export function roundPromo(value: number): number {
  return value >= 100 ? Math.round(value / 10) * 10 : Math.round(value);
}

export function effectivePrice(
  option: Pick<ItemOption, "price">,
  item: Pick<CatalogItem, "promo">,
  today: string,
): number | null {
  if (option.price === null) return null;
  if (!isPromoActive(item, today)) return option.price;
  const discounted = roundPromo((option.price * (100 - item.promo!.percent)) / 100);
  // rounding must never push a sale price above the original, or to ₪0
  return Math.min(option.price, Math.max(1, discounted));
}

export function priceFrom(
  item: Pick<CatalogItem, "options" | "promo">,
  today: string,
): { min: number; max: number } | null {
  const prices = item.options
    .map((o) => effectivePrice(o, item, today))
    .filter((p): p is number => p !== null);
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
}

export function isBuyable(item: Pick<CatalogItem, "availability">): boolean {
  return item.availability === "available";
}

/** "מבצעים חמים": buyable items with an active promo or a ★. */
export function hotDeals(items: CatalogItem[], today: string, limit = 8): CatalogItem[] {
  const tier = (i: CatalogItem) => (i.starred && i.unique ? 0 : i.starred ? 1 : 2);
  const percent = (i: CatalogItem) => (isPromoActive(i, today) ? i.promo!.percent : 0);
  return items
    .filter((i) => isBuyable(i) && (i.starred || isPromoActive(i, today)))
    .sort((a, b) => tier(a) - tier(b) || percent(b) - percent(a) || a.sort - b.sort)
    .slice(0, limit);
}

/** The built-in "דיירים ותיקים" shelf: one-of-a-kind trees not hidden. */
export function veteransShelf(items: CatalogItem[]): CatalogItem[] {
  return items.filter((i) => i.kind === "tree" && i.unique && i.availability !== "hidden");
}
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run lib/catalog-rules.test.ts` → Expected: PASS (all).
Run: `npx vitest run` → Expected: all existing tests still pass.
Run: `npx tsc --noEmit -p .` → Expected: exit 0 (the rename only touched `Tree`).

- [ ] **Step 7: Commit**

```bash
git add site/lib/types.ts site/lib/catalog.ts site/lib/testing/fixtures.ts site/lib/catalog-rules.test.ts
git commit -m "Catalog v2: item/category types and promo/price/deals rules (tested)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Text hygiene and the shared validation module

**Files:**
- Create: `site/lib/catalog-validate.ts`
- Test: `site/lib/catalog-validate.test.ts`

**Interfaces:**
- Consumes: types from Task 1; `isUploadedPhoto(url: string): boolean` from `@/lib/uploads`.
- Produces: `cleanText(value: unknown, opts?: { multiline?: boolean }): string`, `ITEM_SLUG: RegExp`, `CATEGORY_SLUG: RegExp`, `toCategorySlug(name: string): string`, `addDays(day: string, n: number): string`, `type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] }`, `validateItem(input: CatalogItem, today: string): ValidationResult<CatalogItem>`, `validateCategory(input: Category): ValidationResult<Category>`.

- [ ] **Step 1: Write the failing tests**

`site/lib/catalog-validate.test.ts`:
```ts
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/catalog-validate.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

`site/lib/catalog-validate.ts`:
```ts
import type {
  Availability,
  CatalogItem,
  Category,
  ItemKind,
  ItemOption,
  Promo,
} from "@/lib/types";
import { isUploadedPhoto } from "@/lib/uploads";

/**
 * One validation module for every catalog write path — admin forms,
 * Telegram tools and the migration — so they can never drift apart
 * (spec §8.5). Messages are Hebrew: the owner sees them.
 */

// bidi overrides/isolates can visually reorder text (e.g. a price in a
// Telegram preview); LRM/RLM (U+200E/F) are legitimate and kept
const BIDI_CONTROLS = /[‪-‮⁦-⁩]/g;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function cleanText(value: unknown, { multiline = false } = {}): string {
  const s = String(value ?? "")
    .normalize("NFC")
    .replace(BIDI_CONTROLS, "")
    .replace(CONTROL_CHARS, "");
  const shaped = multiline
    ? s.replace(/\r\n?/g, "\n").replace(/\t/g, " ")
    : s.replace(/[\r\n\t]+/g, " ");
  return shaped.trim();
}

export const ITEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATEGORY_SLUG = /^[א-תa-z0-9]+(?:-[א-תa-z0-9]+)*$/;

/** A valid category URL segment from a display name ("עצי פרי והדר" → "עצי-פרי-והדר"). */
export function toCategorySlug(name: string): string {
  const slug = cleanText(name)
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^א-תa-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50)
    .replace(/-$/, "");
  return slug || "קטגוריה";
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function isValidDay(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const AVAILABILITY: Availability[] = ["available", "sold", "hidden"];

export function validateItem(input: CatalogItem, today: string): ValidationResult<CatalogItem> {
  const errors: string[] = [];
  const text = (v: unknown, max: number, label: string, { min = 0, multiline = false } = {}) => {
    const s = cleanText(v, { multiline });
    if (s.length < min) errors.push(min > 1 ? `${label}: לפחות ${min} תווים` : `${label}: חובה`);
    if (s.length > max) errors.push(`${label}: עד ${max} תווים`);
    return s;
  };
  const measure = (v: unknown, max: number, label: string): number | undefined => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > max) {
      errors.push(`${label}: מספר בין 0 ל־${max}`);
      return undefined;
    }
    return n || undefined; // 0 = not set
  };

  if (input.kind !== "tree" && input.kind !== "product") errors.push("סוג: עץ או מוצר");
  const kind: ItemKind = input.kind === "product" ? "product" : "tree";
  const slug = String(input.slug ?? "");
  if (!ITEM_SLUG.test(slug) || slug.length > 60) {
    errors.push("מזהה (slug): אותיות לטיניות קטנות, ספרות ומקפים, עד 60");
  }
  const categorySlug = String(input.categorySlug ?? "").normalize("NFC");
  if (!CATEGORY_SLUG.test(categorySlug) || categorySlug.length > 50) errors.push("קטגוריה: לא תקינה");
  if (!AVAILABILITY.includes(input.availability)) errors.push("זמינות: במלאי / אזל / מוסתר");

  const rawOptions = Array.isArray(input.options) ? input.options : [];
  if (rawOptions.length < 1 || rawOptions.length > 12) errors.push("גדלים: בין 1 ל־12");
  const ids = new Set<string>();
  const options: ItemOption[] = rawOptions.map((o, i) => {
    const n = i + 1;
    if (!/^[a-z0-9]{1,16}$/.test(o.id ?? "") || ids.has(o.id)) errors.push(`גודל ${n}: מזהה לא תקין`);
    ids.add(o.id);
    const price = o.price === null || o.price === undefined ? null : Number(o.price);
    if (price !== null && (!Number.isInteger(price) || price < 1 || price > 5_000_000)) {
      errors.push(`גודל ${n}: מחיר בשקלים שלמים, 1–5,000,000 (או ריק)`);
    }
    return {
      id: o.id,
      labelHe: text(o.labelHe, 40, `גודל ${n} — שם`),
      specHe: text(o.specHe, 80, `גודל ${n} — מידות`),
      price,
      sort: i,
    };
  });

  let promo: Promo | undefined;
  if (input.promo) {
    const percent = Number(input.promo.percent);
    if (!Number.isInteger(percent) || percent < 1 || percent > 70) errors.push("מבצע: אחוז שלם בין 1 ל־70");
    const endsOn = input.promo.endsOn?.trim() || undefined;
    if (endsOn !== undefined && !isValidDay(endsOn)) errors.push("מבצע: תאריך לא תקין");
    else if (endsOn !== undefined && endsOn > addDays(today, 365)) errors.push("מבצע: עד שנה קדימה");
    // a promo that already ended is removed — never left running without an end
    const ended = endsOn !== undefined && isValidDay(endsOn) && endsOn < today;
    if (!ended) promo = { percent, ...(endsOn ? { endsOn } : {}) };
  }

  const photos = Array.isArray(input.photos) ? input.photos : [];
  if (photos.length > 12) errors.push("תמונות: עד 12");
  if (photos.some((p) => !isUploadedPhoto(p))) errors.push("תמונות: רק תמונות שהועלו לאתר");

  const lines = Array.isArray(input.specLines) ? input.specLines : [];
  if (lines.length > 12) errors.push("שורות מפרט: עד 12");
  const specLines = lines.map((l, i) => ({
    k: text(l.k, 80, `מפרט ${i + 1}`),
    v: text(l.v, 80, `מפרט ${i + 1}`),
  }));

  const isTree = kind === "tree";
  const tagCode = isTree ? cleanText(input.tagCode) : "";
  if (!/^[0-9A-Za-z-]{0,12}$/.test(tagCode)) errors.push("מספר עץ: עד 12 ספרות/אותיות");

  const value: CatalogItem = {
    slug,
    kind,
    categorySlug,
    nameHe: text(input.nameHe, 80, "שם", { min: 2 }),
    descriptionHe: text(input.descriptionHe, 1500, "תיאור", { multiline: true }),
    aiNotesHe: text(input.aiNotesHe, 1500, "מידע לעוזר החכם", { multiline: true }),
    photos,
    availability: input.availability,
    starred: Boolean(input.starred),
    sort: Number.isInteger(input.sort) && input.sort >= 0 ? input.sort : 0,
    options,
    ...(promo ? { promo } : {}),
    specLines,
    speciesLatin: isTree ? text(input.speciesLatin, 80, "שם בוטני") : "",
    unique: isTree && Boolean(input.unique),
    tagCode,
    heightM: isTree ? measure(input.heightM, 60, "גובה (מ׳)") : undefined,
    trunkDiameterCm: isTree ? measure(input.trunkDiameterCm, 500, "קוטר גזע (ס״מ)") : undefined,
    ageYears: isTree ? measure(input.ageYears, 2000, "גיל") : undefined,
    rootBallWeightKg: isTree ? measure(input.rootBallWeightKg, 100_000, "משקל גוש (ק״ג)") : undefined,
    requirementsHe: isTree ? text(input.requirementsHe, 300, "דרישות") : "",
    rev: Number.isInteger(input.rev) && input.rev >= 1 ? input.rev : 1,
  };
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

export function validateCategory(input: Category): ValidationResult<Category> {
  const errors: string[] = [];
  const slug = String(input.slug ?? "").normalize("NFC");
  if (!CATEGORY_SLUG.test(slug) || slug.length > 50) errors.push("כתובת הקטגוריה: אותיות, ספרות ומקפים, עד 50");
  const nameHe = cleanText(input.nameHe);
  if (nameHe.length < 2 || nameHe.length > 40) errors.push("שם הקטגוריה: 2–40 תווים");
  const introHe = cleanText(input.introHe, { multiline: true });
  if (introHe.length > 600) errors.push("פתיח: עד 600 תווים");
  if (input.kind !== "tree" && input.kind !== "product") errors.push("סוג קטגוריה: עצים או מוצרים");
  if (input.system !== undefined && input.system !== "veterans") errors.push("קטגוריית מערכת לא מוכרת");
  const value: Category = {
    slug,
    nameHe,
    kind: input.kind,
    introHe,
    sort: Number.isInteger(input.sort) && input.sort >= 0 ? input.sort : 0,
    ...(input.system ? { system: input.system } : {}),
  };
  return errors.length ? { ok: false, errors } : { ok: true, value };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/catalog-validate.test.ts` → Expected: PASS.
Run: `npx vitest run` → Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add site/lib/catalog-validate.ts site/lib/catalog-validate.test.ts
git commit -m "Catalog v2: shared validation + text hygiene (bidi/control stripping, slugs)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: SQLite foundation (driver, schema, connection rules)

**Files:**
- Modify: `site/package.json`, `site/package-lock.json` (dependencies)
- Create: `site/lib/db/data-dir.ts`, `site/lib/db/schema.ts`, `site/lib/db/sqlite.ts`, `site/lib/testing/temp-db.ts`
- Modify: `site/lib/uploads.ts` (uploads follow the data dir)
- Test: `site/lib/db/sqlite.test.ts`

**Interfaces:**
- Produces: `dataDir(): string` (`@/lib/db/data-dir`); `SCHEMA_VERSION = 1`, `SCHEMA_SQL` (`@/lib/db/schema`); `type Db`, `DB_FILE = "nursery.db"`, `openDatabase(dir: string, opts?: { mustExist?: boolean; readonly?: boolean }): Db`, `openMemoryDatabase(): Db`, `applySchema(db: Db): void` (`@/lib/db/sqlite`); `tempDataDirs(): { dir(): string; db(dir?: string): Db; track(db: Db): Db }` (`@/lib/testing/temp-db`); `uploadsDir(): string` (`@/lib/uploads`, replaces the `UPLOADS_DIR` constant).

- [ ] **Step 1: Install the driver and dev tools with exact versions**

```bash
npm install --save-exact better-sqlite3
npm install --save-dev --save-exact @types/better-sqlite3 tsx
node -e "const D=require('better-sqlite3');const db=new D(':memory:');console.log(db.prepare('select sqlite_version() v').get())"
```
Expected: the last command prints `{ v: '3.x.x' }` (native module loads). `package.json` shows exact versions (no `^`) for all three.

- [ ] **Step 2: Write the failing tests**

`site/lib/testing/temp-db.ts`:
```ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { openDatabase, type Db } from "@/lib/db/sqlite";

/** Per-test temp data dirs and DBs, closed and deleted after each test. */
export function tempDataDirs() {
  const dirs: string[] = [];
  const dbs: Db[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) if (db.open) db.close();
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
  const dir = (): string => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "nursery-test-"));
    dirs.push(d);
    return d;
  };
  const track = (db: Db): Db => {
    dbs.push(db);
    return db;
  };
  return { dir, track, db: (d?: string): Db => track(openDatabase(d ?? dir())) };
}
```

`site/lib/db/sqlite.test.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DB_FILE, openDatabase, openMemoryDatabase } from "@/lib/db/sqlite";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

const tables = (db: ReturnType<typeof openMemoryDatabase>) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);

describe("openDatabase", () => {
  it("creates the schema with WAL, foreign keys and the schema version", () => {
    const db = t.db();
    expect(tables(db)).toEqual(expect.arrayContaining(["categories", "items", "item_options", "leads", "docs", "analytics_paths"]));
    expect(db.pragma("user_version", { simple: true })).toBe(1);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });
  it("reopens an existing file without losing data", () => {
    const dir = t.dir();
    const first = openDatabase(dir);
    first.prepare("INSERT INTO docs (key, json) VALUES ('k', '1')").run();
    first.close();
    const again = t.track(openDatabase(dir, { mustExist: true }));
    expect(again.prepare("SELECT json FROM docs WHERE key = 'k'").get()).toEqual({ json: "1" });
  });
  it("refuses to create a file when it must exist or is read-only", () => {
    const dir = t.dir();
    expect(() => openDatabase(dir, { mustExist: true })).toThrow();
    expect(() => openDatabase(dir, { readonly: true })).toThrow();
    expect(fs.existsSync(path.join(dir, DB_FILE))).toBe(false);
  });
});

describe("openMemoryDatabase", () => {
  it("has the full schema", () => {
    const db = t.track(openMemoryDatabase());
    expect(tables(db)).toEqual(expect.arrayContaining(["items", "leads"]));
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run lib/db/sqlite.test.ts` → Expected: FAIL — `@/lib/db/sqlite` not found.

- [ ] **Step 4: Implement data dir, schema and connection**

`site/lib/db/data-dir.ts`:
```ts
import path from "node:path";

/**
 * Where the DB, uploads and backups live: DATA_DIR (resolved absolute) or
 * ./.data. Production sets an absolute DATA_DIR outside the app checkout
 * (PLAN track D). No native imports here — safe for any server module.
 */
export function dataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), ".data");
}
```

`site/lib/db/schema.ts`:
```ts
/** Bump with a migration step in applySchema when the schema changes. */
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS categories (
  slug TEXT PRIMARY KEY,
  name_he TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('tree','product')),
  intro_he TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  system TEXT CHECK (system IS NULL OR system = 'veterans')
);
CREATE TABLE IF NOT EXISTS items (
  slug TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('tree','product')),
  category_slug TEXT NOT NULL REFERENCES categories(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  name_he TEXT NOT NULL,
  description_he TEXT NOT NULL DEFAULT '',
  ai_notes_he TEXT NOT NULL DEFAULT '',
  photos TEXT NOT NULL DEFAULT '[]',
  availability TEXT NOT NULL CHECK (availability IN ('available','sold','hidden')),
  starred INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  promo_percent INTEGER CHECK (promo_percent IS NULL OR promo_percent BETWEEN 1 AND 70),
  promo_ends_on TEXT,
  spec_lines TEXT NOT NULL DEFAULT '[]',
  species_latin TEXT NOT NULL DEFAULT '',
  is_unique INTEGER NOT NULL DEFAULT 0,
  tag_code TEXT NOT NULL DEFAULT '',
  height_m REAL,
  trunk_cm REAL,
  age_years REAL,
  root_ball_kg REAL,
  requirements_he TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS items_category ON items(category_slug);
CREATE TABLE IF NOT EXISTS item_options (
  item_slug TEXT NOT NULL REFERENCES items(slug) ON UPDATE CASCADE ON DELETE CASCADE,
  id TEXT NOT NULL,
  label_he TEXT NOT NULL DEFAULT '',
  spec_he TEXT NOT NULL DEFAULT '',
  price INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_slug, id)
);
CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL, json TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS leads_created ON leads(created_at);
CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY, due_at TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS guides (slug TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects (slug TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS testimonials (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_log (id INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram_convos (chat_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ai_feedback (key TEXT PRIMARY KEY, up INTEGER NOT NULL DEFAULT 0, down INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS analytics_paths (day TEXT NOT NULL, path TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (day, path));
CREATE TABLE IF NOT EXISTS analytics_visitors (day TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (day, hash));
`;
```

`site/lib/db/sqlite.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

export type Db = Database.Database;
export const DB_FILE = "nursery.db";

export interface OpenOptions {
  /** Throw instead of creating a new file (production). */
  mustExist?: boolean;
  /** Read-only, never creates or migrates (next build). */
  readonly?: boolean;
}

export function applySchema(db: Db): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version >= SCHEMA_VERSION) return;
  db.exec(SCHEMA_SQL);
  db.pragma(`user_version = ${SCHEMA_VERSION}`);
}

/**
 * Opens <dir>/nursery.db. Writable connections get WAL (readers never block
 * the writer), secure_delete (deleted PII is overwritten), and the schema.
 * Every open runs quick_check: a damaged file fails loudly at startup
 * instead of corrupting further.
 */
export function openDatabase(dir: string, opts: OpenOptions = {}): Db {
  const readonly = Boolean(opts.readonly);
  if (!readonly) {
    try {
      process.umask(0o077); // DB, -wal/-shm and backups readable by the app user only
    } catch {
      /* not supported in this runtime (e.g. worker threads) */
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const db = new Database(path.join(dir, DB_FILE), {
    readonly,
    fileMustExist: readonly || Boolean(opts.mustExist),
  });
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  if (!readonly) {
    db.pragma("journal_mode = WAL");
    db.pragma("secure_delete = ON");
    applySchema(db);
  }
  const check = db.pragma("quick_check", { simple: true });
  if (check !== "ok") {
    db.close();
    throw new Error(`nursery.db failed its integrity check (${String(check)}) — restore a backup`);
  }
  return db;
}

/** Empty DB with the schema — `next build` without a data file. */
export function openMemoryDatabase(): Db {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  applySchema(db);
  return db;
}
```

In `site/lib/uploads.ts` replace
```ts
export const UPLOADS_DIR = path.join(process.cwd(), ".data", "uploads");
```
with
```ts
/** Uploads live under the data dir (DATA_DIR or ./.data). */
export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}
```
add `import { dataDir } from "@/lib/db/data-dir";`, and replace the two uses of `UPLOADS_DIR` inside the file with `uploadsDir()` (in `mediaFilePath` and `saveImage`).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run lib/db/sqlite.test.ts lib/uploads.test.ts` → Expected: PASS.
Run: `npx vitest run && npx tsc --noEmit -p .` → Expected: all pass, exit 0.

- [ ] **Step 6: Commit**

```bash
git add site/package.json site/package-lock.json site/lib/db/data-dir.ts site/lib/db/schema.ts site/lib/db/sqlite.ts site/lib/db/sqlite.test.ts site/lib/testing/temp-db.ts site/lib/uploads.ts
git commit -m "SQLite foundation: better-sqlite3 (pinned), schema v1, connection rules, DATA_DIR" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Item & category repository

**Files:**
- Create: `site/lib/db/items.ts`
- Test: `site/lib/db/items.test.ts`

**Interfaces:**
- Consumes: `Db` (Task 3); types (Task 1).
- Produces (`@/lib/db/items`): classes `NotFoundError`, `ItemConflictError`, `CategoryInUseError`; `interface ItemRepo { listItems(): CatalogItem[]; getItem(slug: string): CatalogItem | undefined; insertItem(item: Omit<CatalogItem, "rev">): CatalogItem; updateItem(item: CatalogItem): CatalogItem; setStar(slug: string, starred: boolean): CatalogItem; setAvailability(slug: string, availability: Availability): CatalogItem; setPromo(slug: string, promo: Promo | undefined): CatalogItem; setOptionPrice(slug: string, optionId: string, price: number | null): CatalogItem; deleteItem(slug: string): void; listCategories(): Category[]; getCategory(slug: string): Category | undefined; upsertCategory(category: Category): void; deleteCategory(slug: string): void; reorderCategories(slugs: string[]): void }`; `createItemRepo(db: Db): ItemRepo`. All methods are synchronous; writes bump `rev`; `updateItem` requires `item.rev` to equal the stored rev.

- [ ] **Step 1: Write the failing tests**

`site/lib/db/items.test.ts`:
```ts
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

  it("keeps the veterans system flag", () => {
    const { repo } = setup();
    repo.upsertCategory(makeCategory({ slug: "דיירים-ותיקים", nameHe: "דיירים ותיקים", system: "veterans", sort: 0 }));
    expect(repo.getCategory("דיירים-ותיקים")?.system).toBe("veterans");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/db/items.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Implement the repository**

`site/lib/db/items.ts`:
```ts
import type { Db } from "./sqlite";
import type {
  Availability,
  CatalogItem,
  Category,
  ItemKind,
  ItemOption,
  Promo,
} from "@/lib/types";

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}
/** The item changed since it was read (spec §8.3) — re-read and retry. */
export class ItemConflictError extends Error {
  constructor(slug: string) {
    super(`item "${slug}" changed since it was read`);
    this.name = "ItemConflictError";
  }
}
export class CategoryInUseError extends Error {
  constructor(slug: string) {
    super(`category "${slug}" still has items`);
    this.name = "CategoryInUseError";
  }
}

interface ItemRow {
  slug: string;
  kind: ItemKind;
  category_slug: string;
  name_he: string;
  description_he: string;
  ai_notes_he: string;
  photos: string;
  availability: Availability;
  starred: number;
  sort: number;
  promo_percent: number | null;
  promo_ends_on: string | null;
  spec_lines: string;
  species_latin: string;
  is_unique: number;
  tag_code: string;
  height_m: number | null;
  trunk_cm: number | null;
  age_years: number | null;
  root_ball_kg: number | null;
  requirements_he: string;
  rev: number;
}
interface OptionRow {
  item_slug: string;
  id: string;
  label_he: string;
  spec_he: string;
  price: number | null;
  sort: number;
}
interface CategoryRow {
  slug: string;
  name_he: string;
  kind: ItemKind;
  intro_he: string;
  sort: number;
  system: "veterans" | null;
}

const orUndefined = (v: number | null): number | undefined => (v === null ? undefined : v);

function toItem(row: ItemRow, options: ItemOption[]): CatalogItem {
  return {
    slug: row.slug,
    kind: row.kind,
    categorySlug: row.category_slug,
    nameHe: row.name_he,
    descriptionHe: row.description_he,
    aiNotesHe: row.ai_notes_he,
    photos: JSON.parse(row.photos) as string[],
    availability: row.availability,
    starred: row.starred === 1,
    sort: row.sort,
    options,
    ...(row.promo_percent !== null
      ? { promo: { percent: row.promo_percent, ...(row.promo_ends_on ? { endsOn: row.promo_ends_on } : {}) } }
      : {}),
    specLines: JSON.parse(row.spec_lines) as { k: string; v: string }[],
    speciesLatin: row.species_latin,
    unique: row.is_unique === 1,
    tagCode: row.tag_code,
    heightM: orUndefined(row.height_m),
    trunkDiameterCm: orUndefined(row.trunk_cm),
    ageYears: orUndefined(row.age_years),
    rootBallWeightKg: orUndefined(row.root_ball_kg),
    requirementsHe: row.requirements_he,
    rev: row.rev,
  };
}

const toOption = (r: OptionRow): ItemOption => ({
  id: r.id,
  labelHe: r.label_he,
  specHe: r.spec_he,
  price: r.price,
  sort: r.sort,
});

const toCategory = (r: CategoryRow): Category => ({
  slug: r.slug,
  nameHe: r.name_he,
  kind: r.kind,
  introHe: r.intro_he,
  sort: r.sort,
  ...(r.system ? { system: r.system } : {}),
});

function itemParams(item: Omit<CatalogItem, "rev">) {
  return {
    slug: item.slug,
    kind: item.kind,
    category_slug: item.categorySlug,
    name_he: item.nameHe,
    description_he: item.descriptionHe,
    ai_notes_he: item.aiNotesHe,
    photos: JSON.stringify(item.photos),
    availability: item.availability,
    starred: item.starred ? 1 : 0,
    sort: item.sort,
    promo_percent: item.promo?.percent ?? null,
    promo_ends_on: item.promo?.endsOn ?? null,
    spec_lines: JSON.stringify(item.specLines),
    species_latin: item.speciesLatin,
    is_unique: item.unique ? 1 : 0,
    tag_code: item.tagCode,
    height_m: item.heightM ?? null,
    trunk_cm: item.trunkDiameterCm ?? null,
    age_years: item.ageYears ?? null,
    root_ball_kg: item.rootBallWeightKg ?? null,
    requirements_he: item.requirementsHe,
  };
}

export interface ItemRepo {
  listItems(): CatalogItem[];
  getItem(slug: string): CatalogItem | undefined;
  insertItem(item: Omit<CatalogItem, "rev">): CatalogItem;
  updateItem(item: CatalogItem): CatalogItem;
  setStar(slug: string, starred: boolean): CatalogItem;
  setAvailability(slug: string, availability: Availability): CatalogItem;
  setPromo(slug: string, promo: Promo | undefined): CatalogItem;
  setOptionPrice(slug: string, optionId: string, price: number | null): CatalogItem;
  deleteItem(slug: string): void;
  listCategories(): Category[];
  getCategory(slug: string): Category | undefined;
  upsertCategory(category: Category): void;
  deleteCategory(slug: string): void;
  reorderCategories(slugs: string[]): void;
}

export function createItemRepo(db: Db): ItemRepo {
  const selectItems = db.prepare<[], ItemRow>("SELECT * FROM items ORDER BY sort, name_he");
  const selectItem = db.prepare<[string], ItemRow>("SELECT * FROM items WHERE slug = ?");
  const selectAllOptions = db.prepare<[], OptionRow>("SELECT * FROM item_options ORDER BY item_slug, sort");
  const selectOptions = db.prepare<[string], OptionRow>("SELECT * FROM item_options WHERE item_slug = ? ORDER BY sort");
  const insertItemRow = db.prepare(
    `INSERT INTO items (slug, kind, category_slug, name_he, description_he, ai_notes_he, photos, availability, starred, sort,
       promo_percent, promo_ends_on, spec_lines, species_latin, is_unique, tag_code, height_m, trunk_cm, age_years, root_ball_kg,
       requirements_he, rev)
     VALUES (@slug, @kind, @category_slug, @name_he, @description_he, @ai_notes_he, @photos, @availability, @starred, @sort,
       @promo_percent, @promo_ends_on, @spec_lines, @species_latin, @is_unique, @tag_code, @height_m, @trunk_cm, @age_years,
       @root_ball_kg, @requirements_he, 1)`,
  );
  const updateItemRow = db.prepare(
    `UPDATE items SET kind = @kind, category_slug = @category_slug, name_he = @name_he, description_he = @description_he,
       ai_notes_he = @ai_notes_he, photos = @photos, availability = @availability, starred = @starred, sort = @sort,
       promo_percent = @promo_percent, promo_ends_on = @promo_ends_on, spec_lines = @spec_lines, species_latin = @species_latin,
       is_unique = @is_unique, tag_code = @tag_code, height_m = @height_m, trunk_cm = @trunk_cm, age_years = @age_years,
       root_ball_kg = @root_ball_kg, requirements_he = @requirements_he, rev = rev + 1
     WHERE slug = @slug AND rev = @rev`,
  );
  const deleteOptions = db.prepare("DELETE FROM item_options WHERE item_slug = ?");
  const insertOption = db.prepare(
    "INSERT INTO item_options (item_slug, id, label_he, spec_he, price, sort) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const setStarRow = db.prepare("UPDATE items SET starred = ?, rev = rev + 1 WHERE slug = ?");
  const setAvailabilityRow = db.prepare("UPDATE items SET availability = ?, rev = rev + 1 WHERE slug = ?");
  const setPromoRow = db.prepare("UPDATE items SET promo_percent = ?, promo_ends_on = ?, rev = rev + 1 WHERE slug = ?");
  const setOptionPriceRow = db.prepare("UPDATE item_options SET price = ? WHERE item_slug = ? AND id = ?");
  const bumpRev = db.prepare("UPDATE items SET rev = rev + 1 WHERE slug = ?");
  const deleteItemRow = db.prepare("DELETE FROM items WHERE slug = ?");
  const selectCategories = db.prepare<[], CategoryRow>("SELECT * FROM categories ORDER BY sort, name_he");
  const selectCategory = db.prepare<[string], CategoryRow>("SELECT * FROM categories WHERE slug = ?");
  const countInCategory = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM items WHERE category_slug = ?");
  const upsertCategoryRow = db.prepare(
    `INSERT INTO categories (slug, name_he, kind, intro_he, sort, system) VALUES (@slug, @name_he, @kind, @intro_he, @sort, @system)
     ON CONFLICT(slug) DO UPDATE SET name_he = excluded.name_he, kind = excluded.kind, intro_he = excluded.intro_he,
       sort = excluded.sort, system = excluded.system`,
  );
  const deleteCategoryRow = db.prepare("DELETE FROM categories WHERE slug = ?");
  const setCategorySort = db.prepare("UPDATE categories SET sort = ? WHERE slug = ?");

  const getItem = (slug: string): CatalogItem | undefined => {
    const row = selectItem.get(slug);
    return row ? toItem(row, selectOptions.all(slug).map(toOption)) : undefined;
  };
  const mustGet = (slug: string): CatalogItem => {
    const item = getItem(slug);
    if (!item) throw new NotFoundError(`item "${slug}"`);
    return item;
  };
  const writeOptions = (slug: string, options: ItemOption[]) => {
    deleteOptions.run(slug);
    options.forEach((o, i) => insertOption.run(slug, o.id, o.labelHe, o.specHe, o.price, i));
  };
  const changed = (result: { changes: number }, slug: string) => {
    if (result.changes === 0) throw new NotFoundError(`item "${slug}"`);
    return mustGet(slug);
  };

  return {
    listItems() {
      const bySlug = new Map<string, ItemOption[]>();
      for (const r of selectAllOptions.all()) {
        const list = bySlug.get(r.item_slug) ?? [];
        list.push(toOption(r));
        bySlug.set(r.item_slug, list);
      }
      return selectItems.all().map((row) => toItem(row, bySlug.get(row.slug) ?? []));
    },
    getItem,
    insertItem: db.transaction((item: Omit<CatalogItem, "rev">) => {
      insertItemRow.run(itemParams(item));
      writeOptions(item.slug, item.options);
      return mustGet(item.slug);
    }),
    updateItem: db.transaction((item: CatalogItem) => {
      const result = updateItemRow.run({ ...itemParams(item), rev: item.rev });
      if (result.changes === 0) {
        if (!selectItem.get(item.slug)) throw new NotFoundError(`item "${item.slug}"`);
        throw new ItemConflictError(item.slug);
      }
      writeOptions(item.slug, item.options);
      return mustGet(item.slug);
    }),
    setStar: (slug, starred) => changed(setStarRow.run(starred ? 1 : 0, slug), slug),
    setAvailability: (slug, availability) => changed(setAvailabilityRow.run(availability, slug), slug),
    setPromo: (slug, promo) =>
      changed(setPromoRow.run(promo?.percent ?? null, promo?.endsOn ?? null, slug), slug),
    setOptionPrice: db.transaction((slug: string, optionId: string, price: number | null) => {
      if (setOptionPriceRow.run(price, slug, optionId).changes === 0) {
        throw new NotFoundError(`option "${optionId}" of "${slug}"`);
      }
      return changed(bumpRev.run(slug), slug);
    }),
    deleteItem(slug) {
      deleteItemRow.run(slug);
    },
    listCategories: () => selectCategories.all().map(toCategory),
    getCategory(slug) {
      const row = selectCategory.get(slug);
      return row ? toCategory(row) : undefined;
    },
    upsertCategory: db.transaction((c: Category) => {
      const current = selectCategory.get(c.slug);
      if (current && current.kind !== c.kind && countInCategory.get(c.slug)!.n > 0) {
        throw new CategoryInUseError(c.slug);
      }
      upsertCategoryRow.run({
        slug: c.slug,
        name_he: c.nameHe,
        kind: c.kind,
        intro_he: c.introHe,
        sort: c.sort,
        system: c.system ?? null,
      });
    }),
    deleteCategory(slug) {
      try {
        deleteCategoryRow.run(slug);
      } catch (e) {
        if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_FOREIGNKEY") throw new CategoryInUseError(slug);
        throw e;
      }
    },
    reorderCategories: db.transaction((slugs: string[]) => {
      slugs.forEach((slug, i) => setCategorySort.run(i, slug));
    }),
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/db/items.test.ts` → Expected: PASS.
Run: `npx vitest run && npx tsc --noEmit -p .` → Expected: all pass, exit 0.

- [ ] **Step 5: Commit**

```bash
git add site/lib/db/items.ts site/lib/db/items.test.ts
git commit -m "SQLite item/category repository: rev-checked updates, granular setters, FK rules" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Legacy Tree adapter

**Files:**
- Create: `site/lib/db/tree-adapter.ts`
- Test: `site/lib/db/tree-adapter.test.ts`

**Interfaces:**
- Consumes: `effectivePrice`, `isPromoActive` (Task 1); `CatalogItem`, `Tree` types.
- Produces (`@/lib/db/tree-adapter`): `treeFromItem(item: CatalogItem, categoryName: string, today: string): Tree`; `itemFromTree(tree: Tree, existing: CatalogItem | undefined, categorySlug: string, sort: number): Omit<CatalogItem, "rev">`.

- [ ] **Step 1: Write the failing tests**

`site/lib/db/tree-adapter.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { itemFromTree, treeFromItem } from "@/lib/db/tree-adapter";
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/db/tree-adapter.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Implement the adapter**

`site/lib/db/tree-adapter.ts`:
```ts
import { effectivePrice, isPromoActive } from "@/lib/catalog";
import type { Availability, CatalogItem, Promo, Tree } from "@/lib/types";

/**
 * Phase-1 bridge: the current UI, admin and bot still speak `Tree`; the
 * store speaks `CatalogItem`. Removed in phase 6 with the Tree type.
 */

/** Legacy Tree view of an item. The first size option carries the price. */
export function treeFromItem(item: CatalogItem, categoryName: string, today: string): Tree {
  const main = item.options[0];
  const price = main?.price ?? 0;
  const promo =
    main && main.price !== null && isPromoActive(item, today) ? effectivePrice(main, item, today) : null;
  return {
    slug: item.slug,
    code: item.tagCode,
    nameHe: item.nameHe,
    speciesLatin: item.speciesLatin,
    categoryHe: categoryName,
    storyHe: item.descriptionHe,
    aiNotesHe: item.aiNotesHe,
    heightM: item.heightM ?? 0,
    trunkDiameterCm: item.trunkDiameterCm ?? 0,
    ageYears: item.ageYears ?? 0,
    rootBallWeightKg: item.rootBallWeightKg,
    requirementsHe: item.requirementsHe,
    price,
    promoPrice: promo !== null && promo < price ? promo : undefined,
    priceMode: main?.price === null ? "hidden" : "from",
    // legacy "sold" means "אזל" for stock and "hidden" for a veteran
    availability: item.availability === "available" ? "available" : "sold",
    saleType: item.unique ? "unique" : "stock",
    featured: item.starred,
    photos: item.photos,
  };
}

/** Applies a legacy Tree (old admin form / bot) onto the item it came from. */
export function itemFromTree(
  tree: Tree,
  existing: CatalogItem | undefined,
  categorySlug: string,
  sort: number,
): Omit<CatalogItem, "rev"> {
  const price = tree.priceMode === "hidden" || !(tree.price > 0) ? null : Math.round(tree.price);
  const options =
    existing && existing.options.length > 0
      ? existing.options.map((o, i) => (i === 0 ? { ...o, price } : o))
      : [{ id: "main", labelHe: "", specHe: "", price, sort: 0 }];
  let promo: Promo | undefined;
  if (price !== null && typeof tree.promoPrice === "number" && tree.promoPrice > 0 && tree.promoPrice < price) {
    const percent = Math.round((1 - tree.promoPrice / price) * 100);
    if (percent >= 1 && percent <= 70) {
      promo = { percent, ...(existing?.promo?.endsOn ? { endsOn: existing.promo.endsOn } : {}) };
    }
  }
  const unique = tree.saleType === "unique";
  const availability: Availability =
    tree.availability === "sold"
      ? unique || existing?.availability === "hidden"
        ? "hidden"
        : "sold"
      : "available";
  return {
    slug: tree.slug,
    kind: existing?.kind ?? "tree",
    categorySlug,
    nameHe: tree.nameHe,
    descriptionHe: tree.storyHe,
    aiNotesHe: tree.aiNotesHe,
    photos: tree.photos,
    availability,
    starred: tree.featured,
    sort: existing?.sort ?? sort,
    options,
    ...(promo ? { promo } : {}),
    specLines: existing?.specLines ?? [],
    speciesLatin: tree.speciesLatin,
    unique,
    tagCode: tree.code,
    heightM: tree.heightM || undefined,
    trunkDiameterCm: tree.trunkDiameterCm || undefined,
    ageYears: tree.ageYears || undefined,
    rootBallWeightKg: tree.rootBallWeightKg || undefined,
    requirementsHe: tree.requirementsHe ?? "",
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/db/tree-adapter.test.ts` → Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/lib/db/tree-adapter.ts site/lib/db/tree-adapter.test.ts
git commit -m "Legacy Tree ⇄ CatalogItem adapter (keeps the current UI on the new store)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: SQLite store for all collections; reminders as row operations; remove Supabase

**Files:**
- Create: `site/lib/db/defaults.ts`, `site/lib/db/sqlite-store.ts`
- Modify: `site/lib/db/store.ts` (Repo: `saveReminders` → `addReminder` + `markRemindersDone`), `site/lib/db/file-store.ts` (implement the two new methods; import defaults), `site/lib/db/index.ts` (drop the Supabase branch), `site/app/api/cron/reminders/route.ts:44-47`, `site/app/api/telegram/route.ts` (the `rm` branch), `site/lib/secretary.ts` (`create_reminder`), `site/package.json` (remove `@supabase/supabase-js`), `site/.env.example`
- Delete: `site/lib/db/supabase-store.ts`, `supabase/schema.sql` (repo root)
- Test: `site/lib/db/sqlite-store.test.ts`

**Interfaces:**
- Consumes: `createItemRepo`, `ItemRepo` (Task 4); `itemFromTree`, `treeFromItem` (Task 5); `cleanText`, `toCategorySlug` (Task 2); `israelToday` (Task 1); `MAX_PATHS_PER_DAY`, `MAX_VISITORS_PER_DAY`, `PageviewBatch` (`@/lib/track-paths`).
- Produces: `defaultSettings`, `emptyTelegramState`, `normalizeSettings(stored?: Partial<Settings>): Settings`, `normalizeMedia(stored?: Partial<SiteMedia>): SiteMedia`, `normalizeTelegramState(stored?: Partial<TelegramState>): TelegramState` (`@/lib/db/defaults`); `type SyncStore` (Repo with synchronous methods), `ensureCategoryForName(items: ItemRepo, name: string): string`, `createSyncStore(db: Db): SyncStore`, `createSqliteRepo(db: Db): Repo` (`@/lib/db/sqlite-store`); Repo gains `addReminder(reminder: Reminder): Promise<void>` and `markRemindersDone(ids: string[]): Promise<void>`, loses `saveReminders`.

- [ ] **Step 1: Write the failing tests**

`site/lib/db/sqlite-store.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { createSqliteRepo, createSyncStore } from "@/lib/db/sqlite-store";
import { tempDataDirs } from "@/lib/testing/temp-db";
import type { Lead, Reminder } from "@/lib/db/store";
import type { Tree } from "@/lib/types";

const t = tempDataDirs();
const store = () => createSyncStore(t.db());

const tree: Tree = {
  slug: "carob", code: "052", nameHe: "חרוב מצוי", speciesLatin: "Ceratonia siliqua", categoryHe: "צל ונוי",
  storyHe: "צל רחב", aiNotesHe: "", heightM: 4.8, trunkDiameterCm: 45, ageYears: 30, price: 7800,
  priceMode: "from", availability: "available", saleType: "unique", featured: true, photos: [],
};
const lead = (id: string, createdAt: string): Lead => ({
  id, createdAt, name: "דנה", phone: "0501234567", message: "", interest: "", items: [],
  channel: "form", sourcePage: "/", isPro: false, status: "new",
});
const reminder = (id: string, dueAt: string): Reminder => ({
  id, createdAt: dueAt, dueAt, noteHe: id, done: false,
});

describe("trees through the adapter", () => {
  it("creates the category on first use and reads the tree back", () => {
    const s = store();
    s.upsertTree(tree);
    expect(s.getTree("carob")).toMatchObject({ nameHe: "חרוב מצוי", categoryHe: "צל ונוי", featured: true });
    s.upsertTree({ ...tree, nameHe: "חרוב ענק" });
    expect(s.getTrees()).toHaveLength(1);
    expect(s.getTrees()[0].nameHe).toBe("חרוב ענק");
    s.deleteTree("carob");
    expect(s.getTrees()).toEqual([]);
  });
});

describe("leads", () => {
  it("lists newest first and updates status and quotes per row", () => {
    const s = store();
    s.addLead(lead("a", "2026-10-01T10:00:00Z"));
    s.addLead(lead("b", "2026-10-02T10:00:00Z"));
    s.setLeadStatus("a", "contacted");
    s.appendLeadQuote("a", { at: "2026-10-03T10:00:00Z", body: "הצעה", via: "telegram" });
    const [b, a] = s.getLeads();
    expect(b.id).toBe("b");
    expect(a).toMatchObject({ status: "contacted", quotesSent: [{ body: "הצעה" }] });
    s.deleteLead("a");
    expect(s.getLeads().map((l) => l.id)).toEqual(["b"]);
  });
});

describe("reminders", () => {
  it("a reminder added while due ones are being marked done is kept", () => {
    const s = store();
    s.addReminder(reminder("due", "2026-10-01T08:00:00Z"));
    const due = s.getReminders().filter((r) => !r.done);          // cron reads
    s.addReminder(reminder("new", "2026-10-09T08:00:00Z"));       // bot adds meanwhile
    s.markRemindersDone(due.map((r) => r.id));                    // cron writes back
    expect(s.getReminders().map((r) => [r.id, r.done])).toEqual([["due", true], ["new", false]]);
  });
});

describe("documents and lists", () => {
  it("settings fall back to defaults and keep saved values", () => {
    const s = store();
    expect(s.getSettings().showPrices).toBe(true);
    s.saveSettings({ ...s.getSettings(), phone: "04-1111111" });
    expect(s.getSettings().phone).toBe("04-1111111");
    expect(s.getSettings().aiPrompts.secretarySystem).toBe("");
  });
  it("guides keep insertion order across updates", () => {
    const s = store();
    const g = { slug: "g1", titleHe: "א", categoryHe: "", minutes: 3, excerptHe: "", bodyMd: "", published: true };
    s.upsertGuide(g);
    s.upsertGuide({ ...g, slug: "g2" });
    s.upsertGuide({ ...g, titleHe: "עודכן" });
    expect(s.getGuides().map((x) => [x.slug, x.titleHe])).toEqual([["g1", "עודכן"], ["g2", "א"]]);
  });
  it("clients and testimonials are replaced in order", () => {
    const s = store();
    s.saveClients([{ id: "c2", nameHe: "ב", logoUrl: "" }, { id: "c1", nameHe: "א", logoUrl: "" }]);
    expect(s.getClients().map((c) => c.id)).toEqual(["c2", "c1"]);
    s.saveQuotes([{ id: "q1", textHe: "טוב", citeHe: "דנה", published: true }]);
    expect(s.getQuotes()).toHaveLength(1);
  });
  it("AI feedback counts votes per key", () => {
    const s = store();
    s.addAiFeedbackVote("k", "up");
    s.addAiFeedbackVote("k", "up");
    s.addAiFeedbackVote("k", "down");
    expect(s.getAiFeedback()).toEqual({ k: { up: 2, down: 1 } });
  });
});

describe("telegram", () => {
  it("keeps the last 300 log entries and the last 30 convo turns", () => {
    const s = store();
    for (let i = 0; i < 305; i++) s.appendTelegramLog({ at: String(i), kind: "in", text: `m${i}` });
    const log = s.getTelegramLog();
    expect(log).toHaveLength(300);
    expect(log[0].text).toBe("m5");
    const turns = Array.from({ length: 35 }, (_, i) => ({ role: "user" as const, content: String(i), at: "" }));
    s.saveTelegramConvo("42", turns);
    expect(s.getTelegramConvo("42")).toHaveLength(30);
    expect(s.getTelegramConvo("nobody")).toEqual([]);
  });
});

describe("analytics", () => {
  it("merges batches, caps paths per day and keeps 90 days", () => {
    const s = store();
    s.trackPageviews({ day: "2026-10-01", paths: { "/": 2 }, visitors: ["v1"] });
    s.trackPageviews({ day: "2026-10-01", paths: { "/": 1, "/catalog": 1 }, visitors: ["v1", "v2"] });
    expect(s.getAnalytics()["2026-10-01"]).toEqual({ paths: { "/": 3, "/catalog": 1 }, visitors: ["v1", "v2"] });
    const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`/p${i}`, 1]));
    s.trackPageviews({ day: "2026-10-02", paths: many, visitors: [] });
    expect(Object.keys(s.getAnalytics()["2026-10-02"].paths)).toHaveLength(300);
    for (let d = 0; d < 95; d++) {
      const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
      s.trackPageviews({ day, paths: { "/": 1 }, visitors: [] });
    }
    expect(Object.keys(s.getAnalytics())).toHaveLength(90);
  });
});

describe("createSqliteRepo", () => {
  it("exposes the same methods asynchronously", async () => {
    const repo = createSqliteRepo(t.db());
    await repo.addLead(lead("x", "2026-10-01T00:00:00Z"));
    expect((await repo.getLeads()).map((l) => l.id)).toEqual(["x"]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/db/sqlite-store.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Move the defaults into `defaults.ts`**

`site/lib/db/defaults.ts` (the `defaultSettings` body is moved verbatim from `lib/db/file-store.ts` lines 27–59):
```ts
import { site } from "@/lib/site";
import { defaultMedia, emptyAiPrompts } from "./store";
import type { Settings, SiteMedia, TelegramState } from "./store";

export const defaultSettings: Settings = {
  siteName: site.name,
  tagline: site.tagline,
  phone: "04-6300000",
  proPhone: "04-6300001",
  whatsapp: "9725200000000", // international format, no plus
  email: "info@example.co.il",
  hoursHe: "א׳–ה׳ 8:00–16:00 · ו׳ 8:00–12:00 · בתיאום מראש",
  addressHe: "",
  navCoords: "",
  dunams: 120,
  speciesCount: 38,
  showPrices: true,
  aiProvider: "anthropic",
  aiModel: "claude-sonnet-5",
  aiSecretaryModel: "claude-opus-5",
  aiDailyLimit: 400,
  aiIpDailyLimit: 60,
  aiIpMinuteLimit: 8,
  // Deliberately empty: only the owner writes facts about the nursery.
  // Until filled in /admin/ai, the AI refers such questions to the phone.
  aiInfoHe: "",
  aiPrompts: { ...emptyAiPrompts },
  showQuotes: true,
  showClients: true,
  telegramAdminIds: "",
  digestHour: 8,
  nagAfterHours: 48,
  quoteTemplateHe: "",
  weeklyDay: 5, // Friday
  weeklyHour: 9,
  convoTimeoutMin: 30,
};

export const emptyTelegramState: TelegramState = { lastDigestDate: "", naggedLeadIds: [] };

/** Stored settings over defaults — fields added in newer versions appear. */
export function normalizeSettings(stored: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings,
    ...stored,
    aiPrompts: { ...emptyAiPrompts, ...stored.aiPrompts },
  };
}

export function normalizeMedia(stored: Partial<SiteMedia> = {}): SiteMedia {
  return {
    ...defaultMedia,
    ...stored,
    seasonImages: { ...defaultMedia.seasonImages, ...stored.seasonImages },
  };
}

export function normalizeTelegramState(stored: Partial<TelegramState> = {}): TelegramState {
  return { ...emptyTelegramState, ...stored, naggedLeadIds: stored.naggedLeadIds ?? [] };
}
```
In `site/lib/db/file-store.ts` delete the local `defaultSettings` constant and add `import { defaultSettings } from "./defaults";`.

- [ ] **Step 4: Change the Repo contract for reminders and update the callers**

In `site/lib/db/store.ts` replace
```ts
  getReminders(): Promise<Reminder[]>;
  saveReminders(reminders: Reminder[]): Promise<void>;
```
with
```ts
  getReminders(): Promise<Reminder[]>;
  /** Row-level writes: concurrent callers (cron, bot, buttons) never overwrite each other. */
  addReminder(reminder: Reminder): Promise<void>;
  markRemindersDone(ids: string[]): Promise<void>;
```
and update the `Repo` doc comment to: `Storage backend contract — implemented by the SQLite store (lib/db/sqlite-store.ts).`

In `site/lib/db/file-store.ts` replace the `saveReminders` method with:
```ts
  async addReminder(reminder) {
    await mutate(async (db) => {
      db.reminders.push(reminder);
    });
  },
  async markRemindersDone(ids) {
    await mutate(async (db) => {
      for (const r of db.reminders) if (ids.includes(r.id)) r.done = true;
    });
  },
```

In `site/app/api/cron/reminders/route.ts` replace
```ts
  if (due.length > 0) {
    await repo.saveReminders(
      reminders.map((r) => (due.some((d) => d.id === r.id) ? { ...r, done: true } : r)),
    );
  }
```
with
```ts
  if (due.length > 0) await repo.markRemindersDone(due.map((r) => r.id));
```

In `site/app/api/telegram/route.ts` (`action === "rm"` branch) replace
```ts
      const reminders = await repo.getReminders();
      await repo.saveReminders([
        ...reminders,
        {
```
…through the closing `]);` with
```ts
      await repo.addReminder({
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        dueAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
        noteHe: `לחזור אל ${lead.name} (${lead.phone})`,
        leadId: lead.id,
        done: false,
      });
```

In `site/lib/secretary.ts` (`create_reminder`) replace
```ts
    const reminders = await repo.getReminders();
    await repo.saveReminders([...reminders, reminder]);
```
with
```ts
    await repo.addReminder(reminder);
```

- [ ] **Step 5: Remove Supabase**

```bash
git rm site/lib/db/supabase-store.ts ../supabase/schema.sql
npm uninstall @supabase/supabase-js
```
In `site/lib/db/index.ts` replace the selection block (from `/**` "Backend selection" through the `if (useSupabase) {…}` block) with:
```ts
let repoImpl: Repo = fileRepo;
```
(The SQLite switch happens in Task 8.) In `site/.env.example` delete the `SUPABASE_URL=` and `SUPABASE_SERVICE_ROLE_KEY=` lines and any comment block that introduces them. In `site/app/api/cron/reminders/route.ts` replace `const usesFileStore = !process.env.SUPABASE_URL;` with `const usesFileStore = true; // replaced by the SQLite backup in Task 8`.

- [ ] **Step 6: Implement the SQLite store**

`site/lib/db/sqlite-store.ts`:
```ts
import { israelToday } from "@/lib/catalog";
import { cleanText, toCategorySlug } from "@/lib/catalog-validate";
import { MAX_PATHS_PER_DAY, MAX_VISITORS_PER_DAY, type PageviewBatch } from "@/lib/track-paths";
import type { Guide, Project, Tree } from "@/lib/types";
import { normalizeMedia, normalizeSettings, normalizeTelegramState } from "./defaults";
import { createItemRepo, type ItemRepo } from "./items";
import type { Db } from "./sqlite";
import type {
  Analytics,
  ClientEntry,
  ConvoTurn,
  Lead,
  Quote,
  Reminder,
  Repo,
  Settings,
  SiteMedia,
  TelegramLogEntry,
  TelegramState,
} from "./store";
import { itemFromTree, treeFromItem } from "./tree-adapter";

/** Repo with synchronous methods — usable inside db.transaction(). */
export type SyncStore = {
  [K in keyof Repo]: (...args: Parameters<Repo[K]>) => Awaited<ReturnType<Repo[K]>>;
};

/** Category slug for a legacy display name, created (kind tree) on first use. */
export function ensureCategoryForName(items: ItemRepo, name: string): string {
  const clean = cleanText(name) || "ללא קטגוריה";
  const categories = items.listCategories();
  const found = categories.find((c) => c.nameHe === clean && !c.system);
  if (found) return found.slug;
  const base = toCategorySlug(clean);
  let slug = base;
  for (let n = 2; items.getCategory(slug); n++) slug = `${base}-${n}`;
  const sort = Math.max(0, ...categories.map((c) => c.sort)) + 1;
  items.upsertCategory({ slug, nameHe: clean, kind: "tree", introHe: "", sort });
  return slug;
}

const parse = <T>(rows: { json: string }[]): T[] => rows.map((r) => JSON.parse(r.json) as T);

export function createSyncStore(db: Db): SyncStore {
  const items = createItemRepo(db);

  const getDoc = db.prepare<[string], { json: string }>("SELECT json FROM docs WHERE key = ?");
  const putDoc = db.prepare(
    "INSERT INTO docs (key, json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json",
  );
  const doc = <T>(key: string): T | undefined => {
    const row = getDoc.get(key);
    return row ? (JSON.parse(row.json) as T) : undefined;
  };

  const leadsAll = db.prepare<[], { json: string }>("SELECT json FROM leads ORDER BY created_at DESC");
  const leadOne = db.prepare<[string], { json: string }>("SELECT json FROM leads WHERE id = ?");
  const leadInsert = db.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)");
  const leadUpdate = db.prepare("UPDATE leads SET status = ?, json = ? WHERE id = ?");
  const leadDelete = db.prepare("DELETE FROM leads WHERE id = ?");
  const updateLead = db.transaction((id: string, change: (l: Lead) => Lead) => {
    const row = leadOne.get(id);
    if (!row) return;
    const next = change(JSON.parse(row.json) as Lead);
    leadUpdate.run(next.status, JSON.stringify(next), id);
  });

  const remindersAll = db.prepare<[], { json: string }>("SELECT json FROM reminders ORDER BY due_at");
  const reminderInsert = db.prepare("INSERT INTO reminders (id, due_at, done, json) VALUES (?, ?, ?, ?)");
  const reminderOne = db.prepare<[string], { json: string }>("SELECT json FROM reminders WHERE id = ?");
  const reminderDone = db.prepare("UPDATE reminders SET done = 1, json = ? WHERE id = ?");
  const markDone = db.transaction((ids: string[]) => {
    for (const id of ids) {
      const row = reminderOne.get(id);
      if (row) reminderDone.run(JSON.stringify({ ...(JSON.parse(row.json) as Reminder), done: true }), id);
    }
  });

  // ordered JSON lists — one prepared set per table (table names are fixed literals)
  const sortedList = (table: "guides" | "projects") => {
    const all = db.prepare<[], { json: string }>(`SELECT json FROM ${table} ORDER BY sort`);
    const one = db.prepare<[string], { sort: number }>(`SELECT sort FROM ${table} WHERE slug = ?`);
    const next = db.prepare<[], { n: number }>(`SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM ${table}`);
    const upsert = db.prepare(
      `INSERT INTO ${table} (slug, sort, json) VALUES (?, ?, ?) ON CONFLICT(slug) DO UPDATE SET json = excluded.json`,
    );
    const remove = db.prepare(`DELETE FROM ${table} WHERE slug = ?`);
    return {
      list: <T>() => parse<T>(all.all()),
      upsert: db.transaction((slug: string, value: unknown) => {
        const sort = one.get(slug)?.sort ?? next.get()!.n;
        upsert.run(slug, sort, JSON.stringify(value));
      }),
      remove: (slug: string) => void remove.run(slug),
    };
  };
  const replaceList = (table: "clients" | "testimonials") => {
    const all = db.prepare<[], { json: string }>(`SELECT json FROM ${table} ORDER BY sort`);
    const clear = db.prepare(`DELETE FROM ${table}`);
    const insert = db.prepare(`INSERT INTO ${table} (id, sort, json) VALUES (?, ?, ?)`);
    return {
      list: <T>() => parse<T>(all.all()),
      replace: db.transaction((values: { id: string }[]) => {
        clear.run();
        values.forEach((v, i) => insert.run(v.id, i, JSON.stringify(v)));
      }),
    };
  };
  const guides = sortedList("guides");
  const projects = sortedList("projects");
  const clients = replaceList("clients");
  const testimonials = replaceList("testimonials");

  const feedbackAll = db.prepare<[], { key: string; up: number; down: number }>("SELECT key, up, down FROM ai_feedback");
  const voteUp = db.prepare("INSERT INTO ai_feedback (key, up, down) VALUES (?, 1, 0) ON CONFLICT(key) DO UPDATE SET up = up + 1");
  const voteDown = db.prepare("INSERT INTO ai_feedback (key, up, down) VALUES (?, 0, 1) ON CONFLICT(key) DO UPDATE SET down = down + 1");

  const logAll = db.prepare<[], { json: string }>("SELECT json FROM telegram_log ORDER BY id");
  const logInsert = db.prepare("INSERT INTO telegram_log (json) VALUES (?)");
  const logTrim = db.prepare("DELETE FROM telegram_log WHERE id <= (SELECT MAX(id) FROM telegram_log) - 300");
  const appendLog = db.transaction((entry: TelegramLogEntry) => {
    logInsert.run(JSON.stringify(entry));
    logTrim.run();
  });
  const convoOne = db.prepare<[string], { json: string }>("SELECT json FROM telegram_convos WHERE chat_id = ?");
  const convoUpsert = db.prepare(
    "INSERT INTO telegram_convos (chat_id, json) VALUES (?, ?) ON CONFLICT(chat_id) DO UPDATE SET json = excluded.json",
  );

  const pathCount = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM analytics_paths WHERE day = ?");
  const bumpPath = db.prepare("UPDATE analytics_paths SET count = count + ? WHERE day = ? AND path = ?");
  const addPath = db.prepare("INSERT INTO analytics_paths (day, path, count) VALUES (?, ?, ?)");
  const visitorCount = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM analytics_visitors WHERE day = ?");
  const addVisitor = db.prepare("INSERT OR IGNORE INTO analytics_visitors (day, hash) VALUES (?, ?)");
  const keptDays = "SELECT day FROM (SELECT DISTINCT day FROM analytics_paths ORDER BY day DESC LIMIT 90)";
  const prunePaths = db.prepare(`DELETE FROM analytics_paths WHERE day NOT IN (${keptDays})`);
  const pruneVisitors = db.prepare(`DELETE FROM analytics_visitors WHERE day NOT IN (${keptDays})`);
  const allPaths = db.prepare<[], { day: string; path: string; count: number }>("SELECT day, path, count FROM analytics_paths");
  const allVisitors = db.prepare<[], { day: string; hash: string }>("SELECT day, hash FROM analytics_visitors");
  const track = db.transaction((batch: PageviewBatch) => {
    let paths = pathCount.get(batch.day)!.n;
    for (const [path, count] of Object.entries(batch.paths)) {
      if (bumpPath.run(count, batch.day, path).changes > 0) continue;
      if (paths >= MAX_PATHS_PER_DAY) continue;
      addPath.run(batch.day, path, count);
      paths++;
    }
    let visitors = visitorCount.get(batch.day)!.n;
    for (const hash of batch.visitors) {
      if (visitors >= MAX_VISITORS_PER_DAY) break;
      visitors += addVisitor.run(batch.day, hash).changes;
    }
    prunePaths.run();
    pruneVisitors.run();
  });

  const saveTree = db.transaction((tree: Tree) => {
    const existing = items.getItem(tree.slug);
    const categorySlug = ensureCategoryForName(items, tree.categoryHe);
    const next = itemFromTree(tree, existing, categorySlug, items.listItems().length);
    if (existing) items.updateItem({ ...next, rev: existing.rev });
    else items.insertItem(next);
  });
  const categoryNames = () => new Map(items.listCategories().map((c) => [c.slug, c.nameHe]));

  return {
    getTrees() {
      const names = categoryNames();
      const today = israelToday();
      return items.listItems().map((i) => treeFromItem(i, names.get(i.categorySlug) ?? "", today));
    },
    getTree(slug) {
      const item = items.getItem(slug);
      return item ? treeFromItem(item, items.getCategory(item.categorySlug)?.nameHe ?? "", israelToday()) : undefined;
    },
    upsertTree: (tree) => saveTree(tree),
    deleteTree: (slug) => items.deleteItem(slug),

    getLeads: () => parse<Lead>(leadsAll.all()),
    addLead: (lead) => void leadInsert.run(lead.id, lead.createdAt, lead.status, JSON.stringify(lead)),
    setLeadStatus: (id, status) => updateLead(id, (l) => ({ ...l, status })),
    appendLeadQuote: (id, quote) => updateLead(id, (l) => ({ ...l, quotesSent: [...(l.quotesSent ?? []), quote] })),
    deleteLead: (id) => void leadDelete.run(id),

    getSettings: () => normalizeSettings(doc<Partial<Settings>>("settings")),
    saveSettings: (settings) => void putDoc.run("settings", JSON.stringify(settings)),

    getGuides: () => guides.list<Guide>(),
    upsertGuide: (guide) => guides.upsert(guide.slug, guide),
    deleteGuide: (slug) => guides.remove(slug),
    getProjects: () => projects.list<Project>(),
    upsertProject: (project) => projects.upsert(project.slug, project),
    deleteProject: (slug) => projects.remove(slug),

    getMedia: () => normalizeMedia(doc<Partial<SiteMedia>>("media")),
    saveMedia: (media) => void putDoc.run("media", JSON.stringify(media)),

    getReminders: () => parse<Reminder>(remindersAll.all()),
    addReminder: (r) => void reminderInsert.run(r.id, r.dueAt, r.done ? 1 : 0, JSON.stringify(r)),
    markRemindersDone: (ids) => markDone(ids),

    getAiFeedback: () =>
      Object.fromEntries(feedbackAll.all().map((r) => [r.key, { up: r.up, down: r.down }])),
    addAiFeedbackVote: (key, vote) => void (vote === "up" ? voteUp : voteDown).run(key),

    getClients: () => clients.list<ClientEntry>(),
    saveClients: (list) => clients.replace(list),
    getQuotes: () => testimonials.list<Quote>(),
    saveQuotes: (list) => testimonials.replace(list),

    getTelegramState: () => normalizeTelegramState(doc<Partial<TelegramState>>("telegram_state")),
    saveTelegramState: (state) => void putDoc.run("telegram_state", JSON.stringify(state)),
    getTelegramLog: () => parse<TelegramLogEntry>(logAll.all()),
    appendTelegramLog: (entry) => appendLog(entry),

    trackPageviews: (batch) => track(batch),
    getAnalytics() {
      const out: Analytics = {};
      for (const r of allPaths.all()) (out[r.day] ??= { paths: {}, visitors: [] }).paths[r.path] = r.count;
      for (const r of allVisitors.all()) (out[r.day] ??= { paths: {}, visitors: [] }).visitors.push(r.hash);
      return out;
    },

    getTelegramConvo(chatId) {
      const row = convoOne.get(chatId);
      return row ? (JSON.parse(row.json) as ConvoTurn[]) : [];
    },
    saveTelegramConvo: (chatId, turns) => void convoUpsert.run(chatId, JSON.stringify(turns.slice(-30))),
  };
}

/** The async Repo the app uses — same methods, wrapped. */
export function createSqliteRepo(db: Db): Repo {
  const sync = createSyncStore(db);
  return Object.fromEntries(
    Object.entries(sync).map(([name, fn]) => [
      name,
      async (...args: unknown[]) => (fn as (...a: unknown[]) => unknown)(...args),
    ]),
  ) as unknown as Repo;
}
```

- [ ] **Step 7: Run all checks**

Run: `npx vitest run` → Expected: all pass (incl. `sqlite-store.test.ts`).
Run: `npx tsc --noEmit -p .` → Expected: exit 0.
Run: `npx eslint lib/db app/api/cron/reminders/route.ts app/api/telegram/route.ts lib/secretary.ts` → Expected: no errors.
Run: `grep -rn "supabase\|saveReminders" app lib components scripts` → Expected: no matches.

- [ ] **Step 8: Commit**

```bash
git add -A site/lib/db site/app/api/cron/reminders/route.ts site/app/api/telegram/route.ts site/lib/secretary.ts site/package.json site/package-lock.json site/.env.example supabase
git commit -m "SQLite store for every collection; reminders as row ops; Supabase removed" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Explicit, locked, verified migration from db.json (+ dev seed shape)

**Files:**
- Modify: `site/lib/db/defaults.ts` (add `seedTestimonials`, `seedDbShape`, `normalizeDbShape`)
- Create: `site/lib/db/import.ts`, `site/lib/db/migrate-json.ts`, `site/scripts/db-migrate.ts`
- Modify: `site/package.json` (script `db:migrate`)
- Test: `site/lib/db/migrate-json.test.ts`

**Interfaces:**
- Consumes: `createSyncStore`, `ensureCategoryForName` (Task 6); `createItemRepo` (Task 4); `itemFromTree` (Task 5); `validateItem`, `cleanText`, `ITEM_SLUG` (Task 2); `israelToday`; `openDatabase`/`applySchema`/`DB_FILE` (Task 3).
- Produces: `seedDbShape(): DbShape`, `normalizeDbShape(raw: unknown): DbShape` (`@/lib/db/defaults`); `VETERANS_SLUG = "דיירים-ותיקים"`, `VETERANS_INTRO`, `type ImportCounts = Record<"categories"|"items"|"leads"|"reminders"|"guides"|"projects"|"testimonials"|"clients", number>`, `importDbShape(db: Db, shape: DbShape, report: string[]): ImportCounts` (`@/lib/db/import`); `type MigrationResult = { status: "migrated" | "already-migrated" | "nothing-to-migrate"; counts?: ImportCounts; report: string[] }`, `migrateJsonFile(dir: string): MigrationResult` (`@/lib/db/migrate-json`).

- [ ] **Step 1: Write the failing tests**

`site/lib/db/migrate-json.test.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { migrateJsonFile } from "@/lib/db/migrate-json";
import { openDatabase } from "@/lib/db/sqlite";
import { createSyncStore } from "@/lib/db/sqlite-store";
import { createItemRepo } from "@/lib/db/items";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

const fixture = {
  trees: [
    { slug: "ancient-olive-214", code: "214", nameHe: "זית סורי עתיק", speciesLatin: "Olea europaea", categoryHe: "עצי זית",
      storyHe: "סיפור", aiNotesHe: "", heightM: 4.2, trunkDiameterCm: 75, ageYears: 100, price: 24000,
      priceMode: "from", availability: "available", saleType: "unique", featured: true, photos: ["/uploads/olive.jpg"] },
    { slug: "judas-tree", code: "371", nameHe: "כליל‮ החורש", speciesLatin: "", categoryHe: "עצי נוי",
      storyHe: "", aiNotesHe: "", heightM: 0, trunkDiameterCm: 0, ageYears: 0, price: 3900, promoPrice: 3200,
      priceMode: "from", availability: "sold", saleType: "stock", featured: false, photos: ["https://evil.example/x.jpg"] },
    { slug: "secret-price", code: "500", nameHe: "מחיר מוסתר", speciesLatin: "", categoryHe: "עצי נוי",
      storyHe: "", aiNotesHe: "", heightM: 0, trunkDiameterCm: 0, ageYears: 0, price: 9000,
      priceMode: "hidden", availability: "sold", saleType: "unique", featured: false, photos: [] },
  ],
  leads: [
    { id: "l1", createdAt: "2026-09-26T16:42:00Z", name: "נדב", phone: "0507873203", message: "", interest: "",
      items: [{ treeSlug: "pomegranate", treeName: "רימון מובחר", qtyRange: "3" }], channel: "rfq",
      sourcePage: "/catalog", isPro: false, status: "new" },
  ],
  settings: { phone: "04-1234567" },
  reminders: [{ id: "r1", createdAt: "x", dueAt: "2026-10-01T00:00:00Z", noteHe: "לחזור", done: false }],
  telegramLog: [{ at: "x", kind: "in", text: "שלום" }],
  analytics: { "2026-10-01": { paths: { "/": 3 }, visitors: ["v1"] } },
};

function writeJson(dir: string, data: unknown) {
  fs.writeFileSync(path.join(dir, "db.json"), typeof data === "string" ? data : JSON.stringify(data));
}

describe("migrateJsonFile", () => {
  it("imports everything, maps catalog rules, cleans text and reports repairs", () => {
    const dir = t.dir();
    writeJson(dir, fixture);
    const result = migrateJsonFile(dir);
    expect(result.status).toBe("migrated");
    expect(result.counts).toMatchObject({ items: 3, leads: 1, reminders: 1 });
    expect(result.report.join("\n")).toMatch(/judas-tree/);

    const db = t.track(openDatabase(dir, { mustExist: true }));
    const items = createItemRepo(db);
    expect(items.getCategory("דיירים-ותיקים")?.system).toBe("veterans");
    expect(items.getItem("ancient-olive-214")).toMatchObject({ unique: true, starred: true, availability: "available", tagCode: "214" });
    const judas = items.getItem("judas-tree")!;
    expect(judas).toMatchObject({ nameHe: "כליל החורש", availability: "sold", promo: { percent: 18 }, photos: [] });
    const hidden = items.getItem("secret-price")!;
    expect(hidden.options[0].price).toBeNull();
    expect(hidden.availability).toBe("hidden");

    const s = createSyncStore(db);
    expect(s.getSettings().phone).toBe("04-1234567");
    expect(s.getLeads()[0].items[0]).toEqual({ treeSlug: "pomegranate", treeName: "רימון מובחר", qtyRange: "3" });
    expect(s.getTelegramLog()).toHaveLength(1);
    expect(s.getAnalytics()["2026-10-01"].paths["/"]).toBe(3);

    expect(fs.existsSync(path.join(dir, "db.json"))).toBe(false);
    expect(fs.readdirSync(path.join(dir, "backups")).some((f) => f.startsWith("db.json.migrated-"))).toBe(true);
  });

  it("migrates an old db.json that lacks whole collections, using defaults", () => {
    const dir = t.dir();
    writeJson(dir, { trees: [], leads: [] });
    const result = migrateJsonFile(dir);
    expect(result.status).toBe("migrated");
    const s = createSyncStore(t.track(openDatabase(dir, { mustExist: true })));
    expect(s.getQuotes().length).toBeGreaterThan(0); // seed testimonials, as the file store did
    expect(s.getClients()).toEqual([]);
    expect(s.getSettings().showPrices).toBe(true);
  });

  it("aborts on corrupt JSON and leaves db.json untouched with no DB created", () => {
    const dir = t.dir();
    writeJson(dir, "{ not json");
    expect(() => migrateJsonFile(dir)).toThrow();
    expect(fs.readFileSync(path.join(dir, "db.json"), "utf8")).toBe("{ not json");
    expect(fs.existsSync(path.join(dir, "nursery.db"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "nursery.db.tmp"))).toBe(false);
  });

  it("is a no-op once migrated, a no-op without db.json, and refuses to run twice at once", () => {
    const dir = t.dir();
    expect(migrateJsonFile(dir).status).toBe("nothing-to-migrate");
    writeJson(dir, fixture);
    fs.writeFileSync(path.join(dir, "migrate.lock"), "");
    expect(() => migrateJsonFile(dir)).toThrow(/already running/);
    fs.rmSync(path.join(dir, "migrate.lock"));
    expect(migrateJsonFile(dir).status).toBe("migrated");
    expect(migrateJsonFile(dir).status).toBe("already-migrated");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/db/migrate-json.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Add the seed and normalization to `defaults.ts`**

Append to `site/lib/db/defaults.ts` (and extend its imports: `import { trees as seedTrees } from "@/data/trees"; import { quotes as seedQuotes } from "@/data/quotes"; import { guides as seedGuides } from "@/data/guides"; import { projects as seedProjects } from "@/data/projects";` and add `DbShape, Lead, Quote` to the type import from `./store`; `import type { Tree } from "@/lib/types";`):
```ts
export function seedTestimonials(): Quote[] {
  return seedQuotes.map((q, i) => ({ id: `q${i + 1}`, textHe: q.textHe, citeHe: q.citeHe, published: true }));
}

/** First-run development data (never used in production). */
export function seedDbShape(): DbShape {
  return {
    trees: seedTrees,
    leads: [],
    settings: defaultSettings,
    guides: seedGuides,
    projects: seedProjects,
    media: { ...defaultMedia },
    reminders: [],
    aiFeedback: {},
    clients: [],
    quotes: seedTestimonials(),
    telegramState: { ...emptyTelegramState },
    telegramLog: [],
    telegramConvos: {},
    analytics: {},
  };
}

/**
 * A db.json from any version of the file store, with missing collections
 * defaulted exactly as the file store did. Throws on a structurally wrong
 * file — the migration then aborts without touching anything.
 */
export function normalizeDbShape(raw: unknown): DbShape {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("db.json: expected an object");
  const r = raw as Record<string, unknown>;
  const list = <T>(key: string): T[] => {
    const v = r[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) throw new Error(`db.json: "${key}" must be a list`);
    return v as T[];
  };
  const record = <T extends object>(key: string): Partial<T> => {
    const v = r[key];
    if (v === undefined) return {};
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`db.json: "${key}" must be an object`);
    return v as Partial<T>;
  };
  return {
    trees: list<Tree>("trees"),
    leads: list<Lead>("leads"),
    settings: normalizeSettings(record<Settings>("settings")),
    guides: list("guides"),
    projects: list("projects"),
    media: normalizeMedia(record<SiteMedia>("media")),
    reminders: list("reminders"),
    aiFeedback: record<DbShape["aiFeedback"]>("aiFeedback") as DbShape["aiFeedback"],
    clients: list("clients"),
    quotes: r.quotes === undefined ? seedTestimonials() : list<Quote>("quotes"),
    telegramState: normalizeTelegramState(record<TelegramState>("telegramState")),
    telegramLog: list("telegramLog"),
    telegramConvos: record<DbShape["telegramConvos"]>("telegramConvos") as DbShape["telegramConvos"],
    analytics: record<DbShape["analytics"]>("analytics") as DbShape["analytics"],
  };
}
```

- [ ] **Step 4: Implement the import**

`site/lib/db/import.ts`:
```ts
import { randomUUID } from "crypto";
import { israelToday } from "@/lib/catalog";
import { cleanText, ITEM_SLUG, validateItem } from "@/lib/catalog-validate";
import { isUploadedPhoto } from "@/lib/uploads";
import type { CatalogItem } from "@/lib/types";
import { createItemRepo } from "./items";
import type { Db } from "./sqlite";
import { createSyncStore, ensureCategoryForName } from "./sqlite-store";
import type { DbShape, Lead, Reminder } from "./store";
import { itemFromTree } from "./tree-adapter";

export const VETERANS_SLUG = "דיירים-ותיקים";
export const VETERANS_INTRO = "עצים יחידים במינם — כל אחד קיים פעם אחת, עם סיפור משלו, ונמכר אחד־אחד.";

export type ImportCounts = Record<
  "categories" | "items" | "leads" | "reminders" | "guides" | "projects" | "testimonials" | "clients",
  number
>;

/** Brings a legacy item within the validation limits, reporting each repair. */
function repairItem(item: CatalogItem, index: number, report: string[]): CatalogItem {
  const fixed: CatalogItem = { ...item };
  const label = `${item.slug || `#${index + 1}`}`;
  if (!ITEM_SLUG.test(fixed.slug) || fixed.slug.length > 60) {
    fixed.slug = `item-${index + 1}`;
    report.push(`${label}: מזהה לא תקין הוחלף ב־${fixed.slug}`);
  }
  for (const [field, max] of [["nameHe", 80], ["descriptionHe", 1500], ["aiNotesHe", 1500], ["requirementsHe", 300], ["speciesLatin", 80]] as const) {
    const raw = String(fixed[field] ?? "");
    const clean = cleanText(raw, { multiline: field === "descriptionHe" || field === "aiNotesHe" });
    if (clean !== raw.trim()) report.push(`${label}: ${field} נוקה מתווים נסתרים`);
    fixed[field] = clean.length > max ? clean.slice(0, max) : clean;
    if (clean.length > max) report.push(`${label}: ${field} קוצר ל־${max} תווים`);
  }
  if (fixed.nameHe.length < 2) {
    fixed.nameHe = "ללא שם";
    report.push(`${label}: שם חסר — הוגדר "ללא שם"`);
  }
  const photos = fixed.photos.filter(isUploadedPhoto);
  if (photos.length !== fixed.photos.length) report.push(`${label}: הוסרו ${fixed.photos.length - photos.length} תמונות שאינן מהאתר`);
  fixed.photos = photos.slice(0, 12);
  return fixed;
}

/** Imports a whole DbShape. Runs inside the caller's transaction. */
export function importDbShape(db: Db, shape: DbShape, report: string[]): ImportCounts {
  const items = createItemRepo(db);
  const store = createSyncStore(db);
  const today = israelToday();
  const counts: ImportCounts = { categories: 0, items: 0, leads: 0, reminders: 0, guides: 0, projects: 0, testimonials: 0, clients: 0 };

  items.upsertCategory({ slug: VETERANS_SLUG, nameHe: "דיירים ותיקים", kind: "tree", introHe: VETERANS_INTRO, sort: 0, system: "veterans" });
  shape.trees.forEach((tree, i) => {
    const categorySlug = ensureCategoryForName(items, tree.categoryHe);
    const draft = repairItem({ ...itemFromTree(tree, undefined, categorySlug, i), rev: 1 }, i, report);
    const checked = validateItem(draft, today);
    if (!checked.ok) {
      report.push(`${draft.slug}: לא יובא — ${checked.errors.join("; ")}`);
      return;
    }
    items.insertItem(checked.value);
    counts.items++;
  });
  counts.categories = items.listCategories().length;

  for (const raw of shape.leads) {
    // leads are never dropped: missing ids/dates are filled, text is cleaned
    const lead: Lead = {
      ...raw,
      id: raw.id || randomUUID(),
      createdAt: raw.createdAt || new Date(0).toISOString(),
      name: cleanText(raw.name),
      phone: cleanText(raw.phone),
      message: cleanText(raw.message, { multiline: true }),
      interest: cleanText(raw.interest),
      status: raw.status ?? "new",
      items: Array.isArray(raw.items) ? raw.items : [],
    };
    if (!raw.id || !raw.createdAt) report.push(`פנייה ${lead.id}: הושלם מזהה/תאריך חסר`);
    store.addLead(lead);
    counts.leads++;
  }
  for (const r of shape.reminders as Reminder[]) {
    store.addReminder({ ...r, id: r.id || randomUUID() });
    counts.reminders++;
  }
  for (const g of shape.guides) if (g.slug) { store.upsertGuide(g); counts.guides++; } else report.push("מדריך ללא מזהה לא יובא");
  for (const p of shape.projects) if (p.slug) { store.upsertProject(p); counts.projects++; } else report.push("פרויקט ללא מזהה לא יובא");
  store.saveQuotes(shape.quotes.map((q, i) => ({ ...q, id: q.id || `q${i + 1}` })));
  counts.testimonials = shape.quotes.length;
  store.saveClients(shape.clients.map((c, i) => ({ ...c, id: c.id || `c${i + 1}` })));
  counts.clients = shape.clients.length;

  store.saveSettings(shape.settings);
  store.saveMedia(shape.media);
  store.saveTelegramState(shape.telegramState);
  for (const entry of shape.telegramLog.slice(-300)) store.appendTelegramLog(entry);
  for (const [chatId, turns] of Object.entries(shape.telegramConvos)) store.saveTelegramConvo(chatId, turns);
  for (const [key, v] of Object.entries(shape.aiFeedback)) {
    for (let n = 0; n < (v.up ?? 0); n++) store.addAiFeedbackVote(key, "up");
    for (let n = 0; n < (v.down ?? 0); n++) store.addAiFeedbackVote(key, "down");
  }
  for (const [day, entry] of Object.entries(shape.analytics)) {
    store.trackPageviews({ day, paths: entry.paths ?? {}, visitors: entry.visitors ?? [] });
  }
  return counts;
}
```

- [ ] **Step 5: Implement the migration and the CLI**

`site/lib/db/migrate-json.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { israelToday } from "@/lib/catalog";
import { normalizeDbShape } from "./defaults";
import { importDbShape, type ImportCounts } from "./import";
import { applySchema, DB_FILE } from "./sqlite";

export interface MigrationResult {
  status: "migrated" | "already-migrated" | "nothing-to-migrate";
  counts?: ImportCounts;
  report: string[];
}

const TABLE_FOR: Record<keyof ImportCounts, string> = {
  categories: "categories", items: "items", leads: "leads", reminders: "reminders",
  guides: "guides", projects: "projects", testimonials: "testimonials", clients: "clients",
};

/**
 * One-shot db.json → nursery.db (spec §3). Never runs from a request or
 * the build. Builds a temp DB in one transaction, verifies row counts, then
 * renames it into place; on any failure db.json is untouched and no
 * nursery.db exists. db.json is then moved to backups/ (rotated later).
 */
export function migrateJsonFile(dir: string): MigrationResult {
  const dbFile = path.join(dir, DB_FILE);
  const jsonFile = path.join(dir, "db.json");
  if (fs.existsSync(dbFile)) return { status: "already-migrated", report: [] };
  if (!fs.existsSync(jsonFile)) return { status: "nothing-to-migrate", report: [] };

  const lockFile = path.join(dir, "migrate.lock");
  let lock: number;
  try {
    lock = fs.openSync(lockFile, "wx");
  } catch {
    throw new Error("migration already running (migrate.lock exists) — if it crashed, delete the lock file and retry");
  }
  const tmp = path.join(dir, `${DB_FILE}.tmp`);
  const removeTmp = () => {
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) fs.rmSync(f, { force: true });
  };
  try {
    const shape = normalizeDbShape(JSON.parse(fs.readFileSync(jsonFile, "utf8")));
    removeTmp();
    const report: string[] = [];
    const db = new Database(tmp);
    let counts: ImportCounts;
    try {
      db.pragma("foreign_keys = ON");
      applySchema(db);
      counts = db.transaction(() => importDbShape(db, shape, report))();
      for (const [key, table] of Object.entries(TABLE_FOR) as [keyof ImportCounts, string][]) {
        const { n } = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
        if (n !== counts[key]) throw new Error(`count mismatch in ${table}: imported ${counts[key]}, found ${n}`);
      }
      if (counts.leads !== shape.leads.length) throw new Error("leads were dropped — aborting");
    } finally {
      db.close();
    }
    fs.renameSync(tmp, dbFile);
    const backups = path.join(dir, "backups");
    fs.mkdirSync(backups, { recursive: true });
    fs.renameSync(jsonFile, path.join(backups, `db.json.migrated-${israelToday()}`));
    return { status: "migrated", counts, report };
  } catch (e) {
    removeTmp();
    throw e;
  } finally {
    fs.closeSync(lock);
    fs.rmSync(lockFile, { force: true });
  }
}
```

`site/scripts/db-migrate.ts`:
```ts
import { dataDir } from "@/lib/db/data-dir";
import { migrateJsonFile } from "@/lib/db/migrate-json";

const dir = dataDir();
try {
  const result = migrateJsonFile(dir);
  if (result.status === "already-migrated") {
    console.log(`nursery.db already exists in ${dir} — nothing to do.`);
  } else if (result.status === "nothing-to-migrate") {
    console.log(`No db.json in ${dir} — nothing to migrate (development seeds a fresh DB on first start).`);
  } else {
    console.log(`Migrated ${dir}/db.json → nursery.db`);
    console.table(result.counts);
    for (const line of result.report) console.log(`• ${line}`);
  }
} catch (e) {
  console.error("Migration failed — db.json was left untouched:", e instanceof Error ? e.message : e);
  process.exit(1);
}
```

In `site/package.json` scripts add `"db:migrate": "tsx scripts/db-migrate.ts",`.

- [ ] **Step 6: Run the tests and the CLI on a scratch copy**

Run: `npx vitest run lib/db/migrate-json.test.ts` → Expected: PASS.
Run: `npx vitest run && npx tsc --noEmit -p .` → Expected: all pass, exit 0.
Run (scratch copy — never the live data at this step):
```bash
SCR=$(mktemp -d) && cp .data/db.json "$SCR/" && DATA_DIR="$SCR" npm run db:migrate && ls "$SCR" "$SCR/backups"
```
Expected: a counts table matching the real data (6 items, all leads), `nursery.db` in `$SCR`, `db.json.migrated-<date>` in `$SCR/backups`.

- [ ] **Step 7: Commit**

```bash
git add site/lib/db/defaults.ts site/lib/db/import.ts site/lib/db/migrate-json.ts site/lib/db/migrate-json.test.ts site/scripts/db-migrate.ts site/package.json
git commit -m "Explicit db.json → SQLite migration: locked, verified counts, atomic, reported repairs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Switch the app to SQLite; nightly SQLite backups; retire the file store

**Files:**
- Create: `site/lib/db/connection.ts`, `site/lib/db/backup.ts`
- Modify: `site/lib/db/index.ts` (lazy SQLite repo), `site/app/api/cron/reminders/route.ts` (backup block), `site/scripts/dev.mjs` (run the migration first), `site/.env.example` (DATA_DIR), `site/README.md` (data & restore), `QA-CHECKLIST.md`, `PLAN.md`
- Delete: `site/lib/db/file-store.ts`
- Test: `site/lib/db/backup.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `getDb(): Db` (`@/lib/db/connection`) — process-wide singleton honouring the build/production/dev rules; `backupDatabase(db: Db, dir: string, day: string, keep?: number): string` (`@/lib/db/backup`) — returns the backup path.

- [ ] **Step 1: Take "before" screenshots with the current store**

With the dev server running on the file store (`npm run dev:all`), from the scratchpad:
```bash
for p in / /catalog /tree/ancient-olive-214 /tree/judas-tree /sales /catalog/%D7%A2%D7%A6%D7%99-%D7%A6%D7%9C; do
  n=$(echo "$p" | tr '/%' '__'); node shot.mjs "http://localhost:4200$p" "shots/p1-before$n" --segments=3
done
```
Expected: PNGs `shots/p1-before*` exist (kept for comparison in Step 8).

- [ ] **Step 2: Write the failing backup test**

`site/lib/db/backup.test.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { backupDatabase } from "@/lib/db/backup";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

describe("backupDatabase", () => {
  it("writes a checked copy and keeps the newest 14 backups of any kind", () => {
    const dir = t.dir();
    const db = t.db(dir);
    db.prepare("INSERT INTO docs (key, json) VALUES ('settings', '{}')").run();
    const backups = path.join(dir, "backups");
    fs.mkdirSync(backups, { recursive: true });
    for (let i = 1; i <= 15; i++) {
      const f = path.join(backups, `db-2026-08-${String(i).padStart(2, "0")}.json`);
      fs.writeFileSync(f, "{}");
      fs.utimesSync(f, new Date(2026, 7, i), new Date(2026, 7, i));
    }
    const file = backupDatabase(db, dir, "2026-10-01");
    expect(path.basename(file)).toBe("nursery-2026-10-01.db");
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare("SELECT key FROM docs").get()).toEqual({ key: "settings" });
    copy.close();
    const left = fs.readdirSync(backups);
    expect(left).toHaveLength(14);
    expect(left).toContain("nursery-2026-10-01.db");
    expect(left).not.toContain("db-2026-08-01.json");
  });
});
```

Run: `npx vitest run lib/db/backup.test.ts` → Expected: FAIL — module not found.

- [ ] **Step 3: Implement backup and connection**

`site/lib/db/backup.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Db } from "./sqlite";

const BACKUP_FILE = /^(nursery-\d{4}-\d{2}-\d{2}\.db|db-\d{4}-\d{2}-\d{2}\.json|db\.json\.migrated-\d{4}-\d{2}-\d{2})$/;

/**
 * Nightly snapshot via VACUUM INTO (consistent while the app runs), then a
 * quick_check of the copy. Keeps the newest `keep` backups of every kind —
 * the old JSON backups and the migrated db.json age out with them.
 * Restore: stop the app, copy a backup over nursery.db, start (README).
 */
export function backupDatabase(db: Db, dir: string, day: string, keep = 14): string {
  const backups = path.join(dir, "backups");
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  const target = path.join(backups, `nursery-${day}.db`);
  fs.rmSync(target, { force: true });
  db.prepare("VACUUM INTO ?").run(target);
  const copy = new Database(target, { readonly: true, fileMustExist: true });
  try {
    const check = copy.pragma("quick_check", { simple: true });
    if (check !== "ok") throw new Error(`backup failed its integrity check: ${String(check)}`);
  } finally {
    copy.close();
  }
  const all = fs
    .readdirSync(backups)
    .filter((f) => BACKUP_FILE.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(backups, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of all.slice(keep)) fs.rmSync(path.join(backups, f), { force: true });
  return target;
}
```

`site/lib/db/connection.ts`:
```ts
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./data-dir";
import { seedDbShape } from "./defaults";
import { importDbShape } from "./import";
import { DB_FILE, openDatabase, openMemoryDatabase, type Db } from "./sqlite";

const g = globalThis as typeof globalThis & { __nurseryDb?: Db };

/**
 * The process-wide connection (survives dev hot reloads). Rules (spec §3):
 * - `next build` never writes: read-only file, or an empty in-memory DB;
 * - db.json without nursery.db → refuse until `npm run db:migrate`;
 * - production never creates or seeds a DB;
 * - development seeds data/* only when there is no data at all.
 */
export function getDb(): Db {
  if (g.__nurseryDb) return g.__nurseryDb;
  const dir = dataDir();
  const file = path.join(dir, DB_FILE);
  const building = process.env.NEXT_PHASE === "phase-production-build";
  let db: Db;
  if (building) {
    db = fs.existsSync(file) ? openDatabase(dir, { readonly: true }) : openMemoryDatabase();
  } else if (fs.existsSync(file)) {
    db = openDatabase(dir, { mustExist: true });
  } else if (fs.existsSync(path.join(dir, "db.json"))) {
    throw new Error(`Found ${dir}/db.json but no ${DB_FILE} — run \`npm run db:migrate\` first.`);
  } else if (process.env.NODE_ENV === "production") {
    throw new Error(`No database at ${file}. Production never creates an empty one — restore a backup or run the migration.`);
  } else {
    db = openDatabase(dir);
    db.transaction(() => importDbShape(db, seedDbShape(), []))();
  }
  if (process.env.NODE_ENV === "production" && !building && !process.env.DATA_DIR) {
    console.warn("DATA_DIR is not set — data lives in ./.data inside the app folder. Set an absolute DATA_DIR outside the app for production (PLAN track D).");
  }
  g.__nurseryDb = db;
  return db;
}
```

Run: `npx vitest run lib/db/backup.test.ts` → Expected: PASS.

- [ ] **Step 4: Point the repo at SQLite (lazily) and retire the file store**

Replace the body of `site/lib/db/index.ts` above the `export type {…}` block with:
```ts
import { cache } from "react";
import type { Repo } from "./store";
import { getDb } from "./connection";
import { createSqliteRepo } from "./sqlite-store";

/**
 * The SQLite-backed repo, created on first use (so importing this module
 * never opens the DB — e.g. during build analysis of pages that don't read
 * data). Read methods are wrapped in React cache() so one request renders
 * with one read per getter; mutations stay uncached.
 */
let impl: Repo | undefined;
const real = (): Repo => (impl ??= createSqliteRepo(getDb()));

const cachedReads = {
  getTrees: cache(() => real().getTrees()),
  getTree: cache((slug: string) => real().getTree(slug)),
  getLeads: cache(() => real().getLeads()),
  getSettings: cache(() => real().getSettings()),
  getGuides: cache(() => real().getGuides()),
  getProjects: cache(() => real().getProjects()),
  getMedia: cache(() => real().getMedia()),
  getReminders: cache(() => real().getReminders()),
  getAiFeedback: cache(() => real().getAiFeedback()),
  getClients: cache(() => real().getClients()),
  getQuotes: cache(() => real().getQuotes()),
} satisfies Partial<Repo>;

export const repo: Repo = new Proxy({} as Repo, {
  get(_target, prop: string) {
    if (prop in cachedReads) return cachedReads[prop as keyof typeof cachedReads];
    return (...args: unknown[]) => (real()[prop as keyof Repo] as (...a: unknown[]) => unknown)(...args);
  },
});
```
Then:
```bash
git rm site/lib/db/file-store.ts
grep -rn "file-store\|fileRepo" app lib components scripts
```
Expected: no matches.

- [ ] **Step 5: Nightly backup on SQLite; migration in the dev launcher; docs**

In `site/app/api/cron/reminders/route.ts` replace the whole `// --- nightly file-store backup` block (the `const usesFileStore = true;` line through the closing `}` of its `if`) with:
```ts
  // --- nightly database backup ------------------------------------------
  if (state.lastBackupDate !== ilDate) {
    try {
      const file = backupDatabase(getDb(), dataDir(), ilDate);
      logTelegram("cron", `גיבוי יומי של מסד הנתונים נשמר (${path.basename(file)})`);
      state.lastBackupDate = ilDate;
      stateChanged = true;
    } catch (e) {
      console.error("nightly backup failed:", e);
    }
  }
```
and add imports `import { backupDatabase } from "@/lib/db/backup"; import { getDb } from "@/lib/db/connection"; import { dataDir } from "@/lib/db/data-dir";` (keep `path`; remove the `fs` import if nothing else uses it).

In `site/scripts/dev.mjs`, right before `// --- start both, prefixing each output line`, add:
```js
// --- one-time data migration (a no-op once nursery.db exists) ----------
try {
  execSync("npm run db:migrate", { cwd: root, stdio: "inherit" });
} catch {
  console.error("[dev] database migration failed — fix the error above and run again");
  process.exit(1);
}
```

In `site/.env.example` add:
```
# Where the database, uploads and backups live. Default: ./.data inside the app.
# Production: an absolute path OUTSIDE the app folder, e.g. /var/lib/nursery
DATA_DIR=
```

At the top of `site/README.md` (above the create-next-app text) add:
```md
## Data, backups and restore

- All data lives in `DATA_DIR` (default `site/.data`): `nursery.db` (SQLite), `uploads/`, `backups/`.
- First run after upgrading from the JSON store: `npm run db:migrate` (`npm run dev:all` runs it for you). It is a no-op once `nursery.db` exists; the old `db.json` is moved to `backups/`.
- A checked backup `backups/nursery-YYYY-MM-DD.db` is written nightly by the cron job; the newest 14 backups are kept.
- **Restore:** stop the app → copy the chosen `backups/nursery-YYYY-MM-DD.db` over `nursery.db` (delete `nursery.db-wal` and `nursery.db-shm` if present) → start the app.
```

- [ ] **Step 6: Migrate the real data (safely) and run the app**

```bash
# stop the running dev server + bot (they still use the file store)
for pid in $(powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4200 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"); do taskkill //PID $pid //T //F; done
cp .data/db.json "$TEMP/db.json.pre-sqlite-$(date +%F).json"   # extra safety copy outside the repo
npm run db:migrate
npm run dev:all   # (in the background)
```
Expected: migration prints counts (6 items, every lead) and no errors; the dev server starts; `curl -s -o /dev/null -w "%{http_code}" http://localhost:4200/` → `200`.

- [ ] **Step 7: Full verification**

Run: `npx vitest run` → Expected: all pass.
Run: `npx tsc --noEmit -p .` → Expected: exit 0.
Run: `npx eslint lib/db app/api/cron/reminders/route.ts scripts` → Expected: no errors.
Run: `npm run build` → Expected: success (reads `nursery.db` read-only).
Run: `DATA_DIR="$(mktemp -d)" npm run build` → Expected: success with an empty in-memory DB (no file created in that dir).
Run every public page and the admin login: `for p in / /catalog /tree/carob /sales /projects /visit /pro /guides /about /process /accessibility /admin/login /sitemap.xml; do curl -s -o /dev/null -w "%{http_code} $p\n" "http://localhost:4200$p"; done` → Expected: all `200`.
Trigger the cron once locally: `curl -s http://localhost:4200/api/cron/reminders` → Expected: `200`, and `.data/backups/nursery-<today>.db` exists.

- [ ] **Step 8: Visual parity**

Repeat Step 1's loop with prefix `p1-after` and compare each pair (Read both PNGs). Expected: identical content — same items, prices (incl. "₪3,200" / "₪2,610" promos), badges and order. Any difference is a bug to fix before committing.

- [ ] **Step 9: QA checklist, plan status, commit**

Append to `QA-CHECKLIST.md`:
```md
## Catalog v2 · phase 1 — database moved to SQLite

- [ ] **Your data is all there.** Admin → leads: every lead you had, with its items. Catalog: the same 6 trees, prices and promos as before.
- [ ] **Admin edits still save.** Change a tree's price in admin → the new price shows on /catalog. Change it back.
- [ ] **Bot edits still save.** Ask the bot to change a price → ✅ → the site shows it. Ask it to change it back.
- [ ] **Reminders.** On a lead alert tap "⏰ בעוד 3 שעות", and ask the bot "תזכיר לי מחר בבוקר לחזור לדנה". Both appear when you ask the bot "אילו תזכורות פתוחות יש לי?".
- [ ] **Backup.** After the next morning, `site/.data/backups/` contains `nursery-<date>.db`.
```
In `PLAN.md` under Roadmap v3 → B add the line `Phase 1 (SQLite storage) ✅ done <date>.`

```bash
git add -A site/lib/db site/app/api/cron/reminders/route.ts site/scripts/dev.mjs site/.env.example site/README.md QA-CHECKLIST.md PLAN.md
git commit -m "Switch the app to SQLite: lazy repo, build/prod/dev open rules, nightly checked backups; file store retired" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
