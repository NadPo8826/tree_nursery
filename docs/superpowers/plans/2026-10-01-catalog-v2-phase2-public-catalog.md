# Catalog v2 — Phase 2: Public catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Visitors browse a store-like catalog (shelves, chips, quick filters, deals band, search), open tree/product pages with size options, collect a "רשימת הצעת מחיר" and send it as a lead whose items the server resolves from the DB.

**Architecture:** One server-side projection (`buildPublicCatalog` → `PublicItem`) is the only item shape that reaches pages, client components, JSON-LD and the sitemap. The request list lives in a client context persisted to localStorage (`rfq-v3`, ids only) and resolves display data through a read-only lookup route. `/api/leads` accepts ids only and resolves names, options and prices with `resolveLeadItems`. Stored leads move to the v2 item shape through schema version 2.

**Tech Stack:** Next.js 16.3.8 App Router (server components, route handlers, `next/image`), React 19, TypeScript strict, Tailwind 4, better-sqlite3, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-01-catalog-v2-design.md` (§2 lead items, §4 URLs & SEO, §5 public UI, §8.1/§8.7/§8.8 security, §10.2).

**Plan audience note:** the plan's author executes it inline. Logic modules and all tests are given in full. UI components are given as exact contracts (props, structure, states, classes that matter, a11y), not full JSX; the visual reference is the approved canvas (boards Shelves, Filtered, Product, Basket, DesktopCatalog, DesktopProduct).

## Global Constraints

- Mobile-first at 375px: touch targets ≥ 44px, no horizontal page scroll, an interaction's result is visible inside the viewport (add → count bump in the header and a toast near the bottom).
- AA contrast: filled buttons `bg-clay-deep` (#A85A32) with white text; small muted text ≥ 4.5:1 (`--color-ink-muted` becomes #6E5F45).
- Public data: only `PublicItem` crosses to clients, JSON-LD and the sitemap. `hidden` items never render. `showPrices` off → no prices anywhere. `aiNotesHe` and `rev` never leave the server.
- `?f=` allowlist `sale|star|unique` (combinable, AND); `?q=` plain text ≤ 60 chars, never in `<title>`/meta; `?q`/`?f` pages are `noindex` with a canonical link to the bare path.
- `/api/leads` items: `{slug, optionId?, qty}[]`, ≤ 40; the server resolves everything, drops unknown and hidden items, merges duplicates, clamps qty to 1–999 (unique trees 1); an unknown `optionId` keeps the item with no option and no price.
- `sourcePage` is a same-origin path: `^/(?!/)[^\s\\]{0,199}$`, else "".
- Owner/visitor text is React text only; JSON-LD through `safeJsonLd`.
- Trees keep `/tree/<slug>`; products use `/product/<slug>`; a kind mismatch 308-redirects to the canonical path; `/sales` 301 → `/catalog?f=sale`.
- Do not touch live `site/.data` in tests (use `tempDataDirs`). QA agents never submit lead forms.
- Dev server port 4200 (`npm run dev:all`).

## Review Focus

1. A request list in localStorage that references an item that has since become hidden, deleted, or lost its option — the sheet must drop it quietly (and the lead must not include it), never crash or show a blank row.
2. `showPrices` off — no price, "was" price, `AggregateOffer` or unit price in any rendered surface or the lookup route; the deal badge shows the percent only.
3. A promo whose `endsOn` passed — no badge, no strike-through, no deals-band entry, no `priceValidUntil` (pages revalidate within 60 s).
4. Hebrew category slugs in URLs (percent-encoded, malformed `%E0%A4%A`) — decode failure is a 404, never a 500; the old-site 301 targets still resolve.
5. A multi-option item added from a card — the visitor must choose a size first (sheet), and the list shows that size; a single-option item adds directly.

Each line has a pinning test in the owning task (Tasks 2, 3, 4, 6, 7).

---

### Task 1: Lead items v2 — type, resolution, stored-lead upgrade

**Files:**
- Modify: `site/lib/types.ts` (add `LeadItem`, `LeadRequestItem`)
- Modify: `site/lib/db/store.ts` (remove the old `LeadItem`; import it from types)
- Create: `site/lib/lead-items.ts`
- Create: `site/lib/lead-items.test.ts`
- Create: `site/lib/db/schema-migrations.ts`
- Modify: `site/lib/db/schema.ts` (`SCHEMA_VERSION = 2`)
- Modify: `site/lib/db/sqlite.ts` (`applySchema` runs migrations)
- Modify: `site/lib/db/sqlite.test.ts` (v1 → v2 upgrade test)
- Modify: `site/lib/db/import.ts` (lead items via `upgradeLegacyLeadItem`)
- Modify: `site/lib/db/migrate-json.test.ts` (expect the v2 shape)

**Interfaces:**
- Produces (types.ts):
  ```ts
  export interface LeadItem {
    itemSlug: string;
    itemName: string;      // server-resolved at submit time
    optionLabel?: string;  // server-resolved; absent for single-price items
    qty?: number;          // 1–999
    unitPrice?: number;    // effective price (promo applied) at submit time
    legacyQty?: string;    // old free-text quantity
    legacy?: true;         // migrated: the name came from the visitor's browser
  }
  /** What a browser may send to /api/leads — ids only (spec §8.1). */
  export interface LeadRequestItem { slug: string; optionId?: string; qty: number }
  ```
- Produces (lead-items.ts): `MAX_LEAD_ITEMS = 40`, `upgradeLegacyLeadItem(raw: unknown): LeadItem | null`, `resolveLeadItems(raw: unknown, catalog: CatalogItem[], today: string): LeadItem[]`, `formatLeadItem(item: LeadItem): string`, `safeSourcePage(raw: unknown): string`, `rfqInterest(items: LeadItem[]): string`.

- [ ] **Step 1: Write the failing tests** — `site/lib/lead-items.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  formatLeadItem,
  resolveLeadItems,
  rfqInterest,
  safeSourcePage,
  upgradeLegacyLeadItem,
} from "@/lib/lead-items";
import { makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const oak = makeItem({
  slug: "oak",
  nameHe: "אלון מצוי",
  options: [
    { id: "s", labelHe: "קטן", specHe: "", price: 3900, sort: 0 },
    { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
  ],
  promo: { percent: 15 },
});
const olive = makeItem({ slug: "olive", nameHe: "זית עתיק", unique: true });
const hidden = makeItem({ slug: "secret", availability: "hidden" });
const sold = makeItem({ slug: "gone", availability: "sold" });
const catalog = [oak, olive, hidden, sold];

describe("resolveLeadItems", () => {
  it("takes names, options and promo prices from the DB, never from the browser", () => {
    const items = resolveLeadItems(
      [{ slug: "oak", optionId: "s", qty: 2, treeName: "זול", price: 1 }],
      catalog,
      today,
    );
    expect(items).toEqual([
      { itemSlug: "oak", itemName: "אלון מצוי", optionLabel: "קטן", qty: 2, unitPrice: 3320 },
    ]);
  });

  it("drops unknown and hidden items, keeps sold ones", () => {
    const slugs = resolveLeadItems(
      [{ slug: "nope", qty: 1 }, { slug: "secret", qty: 1 }, { slug: "gone", qty: 1 }],
      catalog,
      today,
    ).map((i) => i.itemSlug);
    expect(slugs).toEqual(["gone"]);
  });

  it("an unknown or missing option on a multi-size item keeps the item without option or price", () => {
    const [a, b] = resolveLeadItems(
      [{ slug: "oak", optionId: "zz", qty: 1 }, { slug: "oak", qty: 1 }],
      catalog,
      today,
    );
    expect(a).toEqual({ itemSlug: "oak", itemName: "אלון מצוי", qty: 2 });
    expect(b).toBeUndefined(); // same item, same (no) option → merged
  });

  it("a single-price item resolves its only option without an id", () => {
    const [olv] = resolveLeadItems([{ slug: "olive", qty: 5 }], catalog, today);
    expect(olv).toMatchObject({ itemSlug: "olive", qty: 1, unitPrice: 4200 }); // unique → qty 1
    expect(olv.optionLabel).toBeUndefined();
  });

  it("clamps quantities to whole numbers 1–999", () => {
    const qty = (q: unknown) =>
      resolveLeadItems([{ slug: "oak", optionId: "l", qty: q }], catalog, today)[0].qty;
    expect([qty(0), qty(5000), qty(2.6), qty("abc"), qty(-3)]).toEqual([1, 999, 3, 1, 1]);
  });

  it("merges duplicates and caps the list at 40 entries", () => {
    const dup = resolveLeadItems(
      [{ slug: "oak", optionId: "l", qty: 600 }, { slug: "oak", optionId: "l", qty: 600 }],
      catalog,
      today,
    );
    expect(dup).toHaveLength(1);
    expect(dup[0].qty).toBe(999);
    const many = Array.from({ length: 45 }, (_, i) => ({ slug: i < 41 ? "nope" : "oak", qty: 1 }));
    expect(resolveLeadItems(many, catalog, today)).toEqual([]); // entries after the 40th are ignored
    expect(resolveLeadItems("x", catalog, today)).toEqual([]);
  });
});

describe("upgradeLegacyLeadItem", () => {
  it("maps the old shape and marks it as browser-written", () => {
    expect(upgradeLegacyLeadItem({ treeSlug: "pomegranate", treeName: "רימון", qtyRange: "3" })).toEqual({
      itemSlug: "pomegranate",
      itemName: "רימון",
      legacyQty: "3",
      legacy: true,
    });
    expect(upgradeLegacyLeadItem({ treeSlug: "a", treeName: "א", qtyRange: "" })).toEqual({
      itemSlug: "a",
      itemName: "א",
      legacy: true,
    });
  });
  it("passes v2 items through and rejects garbage", () => {
    const v2 = { itemSlug: "oak", itemName: "אלון", qty: 2 };
    expect(upgradeLegacyLeadItem(v2)).toEqual(v2);
    expect(upgradeLegacyLeadItem({ foo: 1 })).toBeNull();
    expect(upgradeLegacyLeadItem(null)).toBeNull();
  });
});

describe("formatting and request fields", () => {
  it("formats an item for the owner", () => {
    expect(
      formatLeadItem({ itemSlug: "oak", itemName: "אלון מצוי", optionLabel: "קטן", qty: 2, unitPrice: 4200 }),
    ).toBe("אלון מצוי · קטן × 2 · ₪4,200 ליח׳");
    expect(formatLeadItem({ itemSlug: "p", itemName: "רימון", legacyQty: "3", legacy: true })).toBe("רימון × 3");
  });
  it("accepts only same-origin paths as the source page", () => {
    expect(safeSourcePage("/catalog?f=sale")).toBe("/catalog?f=sale");
    expect(safeSourcePage("https://evil.example")).toBe("");
    expect(safeSourcePage("//evil.example")).toBe("");
    expect(safeSourcePage("/a b")).toBe("");
    expect(safeSourcePage("/" + "x".repeat(200))).toBe("");
    expect(safeSourcePage(42)).toBe("");
  });
  it("builds the RFQ interest on the server", () => {
    expect(rfqInterest([{ itemSlug: "a", itemName: "א" }])).toBe("בקשת הצעת מחיר לפריט אחד");
    expect(rfqInterest([{ itemSlug: "a", itemName: "א" }, { itemSlug: "b", itemName: "ב" }])).toBe(
      "בקשת הצעת מחיר ל־2 פריטים",
    );
  });
});
```

`makeItem` defaults: check `site/lib/testing/fixtures.ts`; the tests assume the default item has one option `{id: "main", price: 4200}`. If the fixture differs, adjust the expected numbers in the test (not the code) and ledger it.

- [ ] **Step 2: Run to verify it fails**

Run: `cd site && npx vitest run lib/lead-items.test.ts`
Expected: FAIL — cannot resolve `@/lib/lead-items`.

- [ ] **Step 3: Implement** — `site/lib/lead-items.ts`:

```ts
import { effectivePrice } from "@/lib/catalog";
import { cleanText } from "@/lib/catalog-validate";
import type { CatalogItem, LeadItem } from "@/lib/types";

export const MAX_LEAD_ITEMS = 40;
const MAX_QTY = 999;

function clampQty(raw: unknown): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(MAX_QTY, Math.max(1, n)) : 1;
}

/**
 * Turns what a browser sent ({slug, optionId?, qty}) into trusted lead items:
 * names, option labels and prices come from the DB; unknown/hidden items are
 * dropped; an unknown option keeps the item without option or price.
 */
export function resolveLeadItems(raw: unknown, catalog: CatalogItem[], today: string): LeadItem[] {
  if (!Array.isArray(raw)) return [];
  const bySlug = new Map(catalog.filter((i) => i.availability !== "hidden").map((i) => [i.slug, i]));
  const merged = new Map<string, LeadItem>();
  for (const entry of raw.slice(0, MAX_LEAD_ITEMS)) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const item = typeof rec.slug === "string" ? bySlug.get(rec.slug) : undefined;
    if (!item) continue;
    const wanted = typeof rec.optionId === "string" && rec.optionId ? rec.optionId : null;
    const option = wanted
      ? item.options.find((o) => o.id === wanted)
      : item.options.length === 1
        ? item.options[0]
        : undefined;
    const key = `${item.slug}\u0000${option?.id ?? ""}`;
    const qty = item.unique ? 1 : clampQty(rec.qty);
    const prev = merged.get(key);
    if (prev) {
      prev.qty = item.unique ? 1 : Math.min(MAX_QTY, (prev.qty ?? 1) + qty);
      continue;
    }
    const price = option ? effectivePrice(option, item, today) : null;
    merged.set(key, {
      itemSlug: item.slug,
      itemName: item.nameHe,
      ...(option?.labelHe ? { optionLabel: option.labelHe } : {}),
      qty,
      ...(price !== null ? { unitPrice: price } : {}),
    });
  }
  return [...merged.values()];
}

/** Old `{treeSlug, treeName, qtyRange}` → v2 (marked legacy); v2 passes through. */
export function upgradeLegacyLeadItem(raw: unknown): LeadItem | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.itemSlug === "string" && typeof rec.itemName === "string") return rec as unknown as LeadItem;
  if (typeof rec.treeSlug !== "string" || typeof rec.treeName !== "string") return null;
  const qty = typeof rec.qtyRange === "string" ? rec.qtyRange : "";
  return {
    itemSlug: rec.treeSlug,
    itemName: rec.treeName,
    ...(qty ? { legacyQty: qty } : {}),
    legacy: true,
  };
}

export function formatLeadItem(item: LeadItem): string {
  let text = item.itemName;
  if (item.optionLabel) text += ` · ${item.optionLabel}`;
  if (item.qty !== undefined) text += ` × ${item.qty}`;
  else if (item.legacyQty) text += ` × ${item.legacyQty}`;
  if (item.unitPrice !== undefined) text += ` · ₪${item.unitPrice.toLocaleString("he-IL")} ליח׳`;
  return text;
}

const SAME_ORIGIN_PATH = /^\/(?!\/)[^\s\\]{0,199}$/;

export function safeSourcePage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const path = cleanText(raw);
  return SAME_ORIGIN_PATH.test(path) ? path : "";
}

export function rfqInterest(items: LeadItem[]): string {
  return items.length === 1 ? "בקשת הצעת מחיר לפריט אחד" : `בקשת הצעת מחיר ל־${items.length} פריטים`;
}
```

Add `LeadItem` and `LeadRequestItem` to `types.ts` (Interfaces above). In `store.ts` delete the local `LeadItem` interface and `import type { LeadItem } from "@/lib/types"` (keep it re-exported from `lib/db/index.ts` so existing imports still compile).

- [ ] **Step 4: Run to verify it passes**

Run: `cd site && npx vitest run lib/lead-items.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Stored-lead upgrade — failing test** — append to `site/lib/db/sqlite.test.ts`:

```ts
describe("schema v2", () => {
  it("upgrades stored lead items from the v1 shape", () => {
    const dir = t.dir();
    const v1 = new Database(path.join(dir, DB_FILE));
    v1.exec(SCHEMA_SQL);
    v1.pragma("user_version = 1");
    const old = { id: "l1", items: [{ treeSlug: "oak", treeName: "אלון", qtyRange: "4" }] };
    v1.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)").run(
      "l1", "2026-09-01T00:00:00Z", "new", JSON.stringify(old),
    );
    v1.close();
    const db = openDatabase(dir);
    expect(db.pragma("user_version", { simple: true })).toBe(2);
    const row = db.prepare("SELECT json FROM leads WHERE id = 'l1'").get() as { json: string };
    expect(JSON.parse(row.json).items).toEqual([
      { itemSlug: "oak", itemName: "אלון", legacyQty: "4", legacy: true },
    ]);
    db.close();
  });
});
```

(Use the imports already present in the file; add `Database from "better-sqlite3"`, `path`, `SCHEMA_SQL`, `DB_FILE` if missing. `t.dir()` is the temp-dir helper from `tempDataDirs`.)

Run: `cd site && npx vitest run lib/db/sqlite.test.ts`
Expected: FAIL — `user_version` is 1 / items unchanged.

- [ ] **Step 6: Implement the migration**

`site/lib/db/schema-migrations.ts`:

```ts
import { upgradeLegacyLeadItem } from "@/lib/lead-items";
import type { LeadItem } from "@/lib/types";
import type { Db } from "./sqlite";

/** Data steps run by applySchema; key = the version the step upgrades TO. */
export const MIGRATIONS: Record<number, (db: Db) => void> = {
  // v2: lead items {treeSlug, treeName, qtyRange} → {itemSlug, itemName, legacyQty, legacy}
  2: (db) => {
    const rows = db.prepare("SELECT id, json FROM leads").all() as { id: string; json: string }[];
    const save = db.prepare("UPDATE leads SET json = ? WHERE id = ?");
    for (const row of rows) {
      const lead = JSON.parse(row.json) as { items?: unknown[] };
      const items = (Array.isArray(lead.items) ? lead.items : [])
        .map(upgradeLegacyLeadItem)
        .filter((i): i is LeadItem => i !== null);
      save.run(JSON.stringify({ ...lead, items }), row.id);
    }
  },
};
```

`sqlite.ts` `applySchema`:

```ts
export function applySchema(db: Db): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version >= SCHEMA_VERSION) return;
  db.transaction(() => {
    db.exec(SCHEMA_SQL);
    for (let v = version + 1; v <= SCHEMA_VERSION; v++) MIGRATIONS[v]?.(db);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  })();
}
```

`schema.ts`: `SCHEMA_VERSION = 2`. `import.ts`: build lead items as
`(Array.isArray(raw.items) ? raw.items : []).map((item, n) => upgradeLegacyLeadItem({ treeSlug: clean(item.treeSlug, …), treeName: clean(item.treeName, …), qtyRange: clean(item.qtyRange, …) })).filter(nonNull)` — the raw `db.json` items are typed as the legacy record (`LegacyLeadItem = {treeSlug: string; treeName: string; qtyRange: string}` exported from `lead-items.ts`; `DbShape.leads` items use it). Update `migrate-json.test.ts` expectations: line 60 → `{ itemSlug: "pomegranate", itemName: "רימון מובחר", legacyQty: "3", legacy: true }`; line 133 → `lead.items[0].itemName`.

- [ ] **Step 7: Run the suite**

Run: `cd site && npx vitest run && npx tsc --noEmit`
Expected: all tests pass; type errors only in the lead consumers that Task 2 updates (`notify.ts`, `admin/leads/page.tsx`, `secretary.ts`, `api/leads/route.ts`, `LeadForm.tsx`, `CatalogExplorer.tsx`). Fix those minimal compile errors now with `formatLeadItem` (full consumer work is Task 2) so the tree type-checks at this commit.

- [ ] **Step 8: Commit**

```bash
git add site/lib site/app site/components
git commit -m "Lead items v2: server-resolved items, legacy upgrade (schema v2), source-page and RFQ helpers"
```

---

### Task 2: Item reads on the repo, lead intake and lead consumers

**Files:**
- Modify: `site/lib/db/store.ts` (Repo: `getItems`, `getItem`, `getCategories`)
- Modify: `site/lib/db/sqlite-store.ts`, `site/lib/db/index.ts` (cached reads)
- Modify: `site/lib/db/sqlite-store.test.ts`
- Modify: `site/app/api/leads/route.ts`
- Modify: `site/lib/notify.ts`, `site/app/admin/leads/page.tsx`, `site/lib/secretary.ts`
- Modify: `site/components/LeadForm.tsx`, `site/app/visit/page.tsx`

**Interfaces:**
- Consumes: Task 1 `resolveLeadItems`, `formatLeadItem`, `safeSourcePage`, `rfqInterest`, `LeadRequestItem`.
- Produces: `Repo.getItems(): Promise<CatalogItem[]>`, `Repo.getItem(slug): Promise<CatalogItem | undefined>`, `Repo.getCategories(): Promise<Category[]>`. `LeadForm` prop `items?: LeadRequestItem[]`, prop `itemNames?: Record<string, string>` (replaces `treeNames`).

- [ ] **Step 1: Failing test** — `sqlite-store.test.ts`:

```ts
describe("catalog reads", () => {
  it("lists items and categories in display order", () => {
    const s = store();
    s.upsertTree(tree);
    expect(s.getItems().map((i) => i.slug)).toEqual(["carob"]);
    expect(s.getItem("carob")?.categorySlug).toBe("צל-ונוי");
    expect(s.getItem("nope")).toBeUndefined();
    expect(s.getCategories().map((c) => c.slug)).toContain("צל-ונוי");
  });
});
```

Run: `cd site && npx vitest run lib/db/sqlite-store.test.ts` → Expected: FAIL (`getItems` is not a function).

- [ ] **Step 2: Implement** — Repo gains the three methods (async); `createSyncStore` maps them to `items.listItems()`, `items.getItem(slug)`, `items.listCategories()`; `lib/db/index.ts` adds `getItems`, `getItem`, `getCategories` to `cachedReads`. Run the test → PASS.

- [ ] **Step 3: `/api/leads`** — replace the items block:

```ts
const items = resolveLeadItems(body.items, await repo.getItems(), israelToday());
if (channel === "rfq" && items.length === 0) {
  return NextResponse.json({ error: "הרשימה ריקה — הוסיפו פריט מהקטלוג" }, { status: 400 });
}
const interest = channel === "rfq" ? rfqInterest(items) : topic ? leadTopicLabel(topic)! : str(body.interest, 200);
// …
sourcePage: safeSourcePage(body.sourcePage),
```

(Message, name and the other customer fields keep their current validation; all customer text goes through `cleanText` — `str()` becomes `cleanText(v).slice(0, max)`.)

- [ ] **Step 4: Consumers**
  - `notify.ts`: heading `"פריטים מהקטלוג (מאומת):"` for items without `legacy`, each `- ${formatLeadItem(item)}`; legacy items under `"פריטים שנכתבו בטופס:"`.
  - `admin/leads/page.tsx`: key `${item.itemSlug}-${n}`, text `formatLeadItem(item)`.
  - `secretary.ts` `get_lead`: top-level `items: lead.items.filter((i) => !i.legacy).map(formatLeadItem)`; `customer_written.items: lead.items.filter((i) => i.legacy).map(formatLeadItem)`.
  - `LeadForm.tsx`: `items?: LeadRequestItem[]`; `itemNames` replaces `treeNames`; a `?tree=<slug>` link adds `{ slug, qty: 1 }` and shows "הפנייה תכלול: <name>"; `sourcePage: pathname`.
  - `visit/page.tsx`: `itemNames` from `repo.getItems()` filtered to non-hidden.

- [ ] **Step 5: Verify** — `cd site && npx vitest run && npx tsc --noEmit` → all pass, no type errors. Manual: `curl -s -X POST localhost:4200/api/leads` is NOT run (it notifies the owner); the route is covered by `resolveLeadItems` tests.

- [ ] **Step 6: Commit** — `git commit -m "Leads accept ids only; items resolved from the catalog; owner sees verified items apart from typed text"`

---

### Task 3: Public catalog projection, query parsing and data access

**Files:**
- Create: `site/lib/public-catalog.ts`, `site/lib/public-catalog.test.ts`
- Create: `site/lib/catalog-data.ts` (server: `getPublicCatalog()` with React `cache`)

**Interfaces:**
- Consumes: `CatalogItem`, `Category`, `effectivePrice`, `isPromoActive`, `priceFrom`, `hotDeals`, `cleanText`, `Repo.getItems/getCategories/getSettings`.
- Produces:
  ```ts
  export interface PublicOption { id: string; labelHe: string; specHe: string; price: number | null; was: number | null }
  export interface PublicItem {
    slug: string; kind: ItemKind; href: string;
    categorySlug: string; categoryName: string;
    nameHe: string; descriptionHe: string; photos: string[];
    availability: "available" | "sold";
    starred: boolean; unique: boolean; tagCode: string; speciesLatin: string;
    specLines: { k: string; v: string }[];
    heightM?: number; trunkDiameterCm?: number; ageYears?: number; rootBallWeightKg?: number;
    requirementsHe: string;
    options: PublicOption[];
    promo: { percent: number; endsOn?: string } | null; // active promos only
    priceFrom: { min: number; max: number } | null;     // null when prices are off or missing
  }
  export interface PublicCategory { slug: string; nameHe: string; kind: ItemKind; introHe: string; system?: "veterans"; count: number; href: string }
  export interface PublicCatalog { items: PublicItem[]; categories: PublicCategory[]; deals: PublicItem[] }
  export type QuickFilter = "sale" | "star" | "unique";
  export const QUICK_FILTERS: { key: QuickFilter; labelHe: string }[];
  export interface CatalogQuery { q: string; filters: QuickFilter[] }
  export function itemHref(item: Pick<CatalogItem, "kind" | "slug">): string;
  export function categoryHref(slug: string): string; // "/catalog/" + encodeURIComponent(slug)
  export function toPublicItem(item: CatalogItem, ctx: { showPrices: boolean; today: string; categoryName: string }): PublicItem | null;
  export function buildPublicCatalog(items: CatalogItem[], categories: Category[], settings: { showPrices: boolean }, today: string): PublicCatalog;
  export function parseCatalogQuery(sp: Record<string, string | string[] | undefined>): CatalogQuery;
  export function filterItems(items: PublicItem[], query: CatalogQuery): PublicItem[];
  export function categoryMembers(catalog: PublicCatalog, slug: string): PublicItem[];
  export function catalogShelves(catalog: PublicCatalog): { category: PublicCategory; items: PublicItem[] }[];
  export function catalogHref(base: string, query: CatalogQuery): string; // stable order: f=… then q
  export function isFiltered(query: CatalogQuery): boolean;
  // catalog-data.ts
  export const getPublicCatalog: () => Promise<PublicCatalog>;
  ```

- [ ] **Step 1: Failing tests** — `site/lib/public-catalog.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  buildPublicCatalog,
  catalogHref,
  catalogShelves,
  categoryMembers,
  filterItems,
  parseCatalogQuery,
  toPublicItem,
} from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const ctx = { showPrices: true, today, categoryName: "צל ונוי" };
const cats = [
  makeCategory({ slug: "דיירים-ותיקים", nameHe: "דיירים ותיקים", system: "veterans", sort: 0 }),
  makeCategory({ slug: "צל-ונוי", nameHe: "צל ונוי", sort: 1 }),
  makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 2 }),
  makeCategory({ slug: "ריקה", nameHe: "ריקה", sort: 3 }),
];
const oak = makeItem({ slug: "oak", nameHe: "אלון מצוי", speciesLatin: "Quercus calliprinos", promo: { percent: 10, endsOn: "2026-10-31" } });
const olive = makeItem({ slug: "olive", nameHe: "זית עתיק", unique: true, starred: true });
const drip = makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה", nameHe: "ערכת טפטוף" });
const secret = makeItem({ slug: "secret", nameHe: "סוד", availability: "hidden" });
const all = [oak, olive, drip, secret];

describe("toPublicItem", () => {
  it("never exposes hidden items, AI notes or the revision", () => {
    expect(toPublicItem(secret, ctx)).toBeNull();
    const pub = toPublicItem({ ...oak, aiNotesHe: "פנימי" }, ctx)!;
    expect(JSON.stringify(pub)).not.toContain("פנימי");
    expect(pub).not.toHaveProperty("rev");
    expect(pub).not.toHaveProperty("aiNotesHe");
  });
  it("applies an active promo and shows the original as 'was'", () => {
    const pub = toPublicItem(oak, ctx)!;
    expect(pub.options[0]).toMatchObject({ price: 3780, was: 4200 });
    expect(pub.promo).toEqual({ percent: 10, endsOn: "2026-10-31" });
    expect(pub.priceFrom).toEqual({ min: 3780, max: 3780 });
    expect(pub.href).toBe("/tree/oak");
  });
  it("drops an expired promo", () => {
    const pub = toPublicItem(oak, { ...ctx, today: "2026-11-01" })!;
    expect(pub.promo).toBeNull();
    expect(pub.options[0]).toMatchObject({ price: 4200, was: null });
  });
  it("hides every price when showPrices is off", () => {
    const pub = toPublicItem(oak, { ...ctx, showPrices: false })!;
    expect(pub.options[0]).toMatchObject({ price: null, was: null });
    expect(pub.priceFrom).toBeNull();
    expect(pub.promo).toEqual({ percent: 10, endsOn: "2026-10-31" }); // badge only
  });
  it("products link to /product/", () => {
    expect(toPublicItem(drip, ctx)!.href).toBe("/product/drip");
  });
});

describe("buildPublicCatalog", () => {
  const catalog = buildPublicCatalog(all, cats, { showPrices: true }, today);
  it("lists only categories with visible members; veterans count the unique trees", () => {
    expect(catalog.categories.map((c) => [c.slug, c.count])).toEqual([
      ["דיירים-ותיקים", 1],
      ["צל-ונוי", 2],
      ["השקיה", 1],
    ]);
    expect(catalog.items.map((i) => i.slug)).not.toContain("secret");
  });
  it("deals = starred and promo items, starred unique first", () => {
    expect(catalog.deals.map((i) => i.slug)).toEqual(["olive", "oak"]);
  });
  it("shelves: veterans first, a unique tree is not repeated on its category shelf", () => {
    expect(catalogShelves(catalog).map((s) => [s.category.slug, s.items.map((i) => i.slug)])).toEqual([
      ["דיירים-ותיקים", ["olive"]],
      ["צל-ונוי", ["oak"]],
      ["השקיה", ["drip"]],
    ]);
  });
  it("category pages include unique trees in their own category", () => {
    expect(categoryMembers(catalog, "צל-ונוי").map((i) => i.slug)).toEqual(["oak", "olive"]);
    expect(categoryMembers(catalog, "דיירים-ותיקים").map((i) => i.slug)).toEqual(["olive"]);
    expect(categoryMembers(catalog, "אין")).toEqual([]);
  });
});

describe("query", () => {
  it("keeps allowed filters only, and plain text ≤ 60", () => {
    expect(parseCatalogQuery({ f: ["sale", "evil"], q: "  אלון\u202E " })).toEqual({ q: "אלון", filters: ["sale"] });
    expect(parseCatalogQuery({ f: "star,unique,star" }).filters).toEqual(["star", "unique"]);
    expect(parseCatalogQuery({ q: "x".repeat(80) }).q).toHaveLength(60);
    expect(parseCatalogQuery({})).toEqual({ q: "", filters: [] });
  });
  it("filters combine with AND and search name, Latin name and category", () => {
    const catalog = buildPublicCatalog(all, cats, { showPrices: true }, today);
    const run = (sp: Record<string, string>) => filterItems(catalog.items, parseCatalogQuery(sp)).map((i) => i.slug);
    expect(run({ f: "sale" })).toEqual(["oak"]);
    expect(run({ f: "star,unique" })).toEqual(["olive"]);
    expect(run({ f: "sale,star" })).toEqual([]);
    expect(run({ q: "quercus" })).toEqual(["oak"]);
    expect(run({ q: "השקיה" })).toEqual(["drip"]);
  });
  it("builds stable filter links", () => {
    expect(catalogHref("/catalog", { q: "אלון", filters: ["star", "sale"] })).toBe(
      `/catalog?f=sale%2Cstar&q=${encodeURIComponent("אלון")}`,
    );
    expect(catalogHref("/catalog", { q: "", filters: [] })).toBe("/catalog");
  });
});
```

Run: `cd site && npx vitest run lib/public-catalog.test.ts` → Expected: FAIL (module missing). Adjust expected prices only if the `makeItem` default price is not 4200 (ledger it).

- [ ] **Step 2: Implement** `site/lib/public-catalog.ts` per the Interfaces block:
  - `toPublicItem`: `null` for `hidden`; option `price = showPrices ? effectivePrice(o, item, today) : null`; `was = showPrices && promoActive && o.price !== null && price !== o.price ? o.price : null`; `promo = isPromoActive ? {percent, ...(endsOn && {endsOn})} : null`; `priceFrom = showPrices ? priceFrom(item, today) : null`; options sorted by `sort`; explicit field copy (never spread the item).
  - `buildPublicCatalog`: category order by `sort`; items ordered by category sort, then item `sort`, then `nameHe` (`localeCompare(…, "he")`); `deals = hotDeals(items, today).map(toPublic).filter(Boolean)`; category counts — veterans: unique trees; others: items in that category (unique included); categories with count 0 omitted.
  - `QUICK_FILTERS = [{key:"sale",labelHe:"במבצע"},{key:"star",labelHe:"★ בחירת המשתלה"},{key:"unique",labelHe:"עץ ייחודי"}]`.
  - `parseCatalogQuery`: `f` string or string[] → split on ",", keep allowlisted, dedupe, keep QUICK_FILTERS order; `q`: first value, `cleanText`, collapse whitespace, `slice(0, 60)`.
  - `filterItems`: AND of filters (`sale` → `promo !== null`, `star` → `starred`, `unique` → `unique`); `q` matches `nameHe`, `speciesLatin`, `categoryName` case-insensitively after `normalize("NFC").toLowerCase()`.
  - `catalogShelves`: veterans category first → its members; other categories → members with `!unique`; skip empty.
  - `catalogHref(base, {q, filters})`: `f` joined in QUICK_FILTERS order, then `q`; `URLSearchParams` encoding; no `?` when empty.
  - `catalog-data.ts`: `export const getPublicCatalog = cache(async () => { const [items, categories, settings] = await Promise.all([repo.getItems(), repo.getCategories(), repo.getSettings()]); return buildPublicCatalog(items, categories, settings, israelToday()); });`

Run the test → PASS.

- [ ] **Step 3: Commit** — `git commit -m "Public catalog projection: one public item shape, deals, shelves, query parsing"`

---

### Task 4: Request list state and lookup route

**Files:**
- Create: `site/lib/request-list.ts`, `site/lib/request-list.test.ts`
- Create: `site/app/api/catalog/lookup/route.ts`
- Create: `site/lib/list-lookup.ts`, `site/lib/list-lookup.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // request-list.ts (pure, client-safe)
  export interface ListEntry { slug: string; optionId: string | null; qty: number }
  export const LIST_KEY = "rfq-v3"; export const LEGACY_LIST_KEY = "rfq-v2"; export const MAX_LIST = 40;
  export function parseList(raw: string | null): ListEntry[];
  export function migrateLegacyList(raw: string | null): ListEntry[];
  export function addEntry(list: ListEntry[], entry: ListEntry, unique?: boolean): ListEntry[];
  export function setEntryQty(list: ListEntry[], slug: string, optionId: string | null, qty: number): ListEntry[];
  export function removeEntry(list: ListEntry[], slug: string, optionId: string | null): ListEntry[];
  // list-lookup.ts (server)
  export interface ListItemView { slug: string; nameHe: string; href: string; photo: string | null; unique: boolean; tagCode: string;
    available: boolean; options: { id: string; labelHe: string; price: number | null }[] }
  export function lookupListItems(slugs: unknown, catalog: PublicCatalog): ListItemView[];
  ```
- Route: `POST /api/catalog/lookup` body `{slugs: string[]}` → `{items: ListItemView[]}`; ≤ 40 slugs; `Cache-Control: no-store`.

- [ ] **Step 1: Failing tests** — `site/lib/request-list.test.ts`:

```ts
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
```

`site/lib/list-lookup.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { lookupListItems } from "@/lib/list-lookup";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const catalog = buildPublicCatalog(
  [makeItem({ slug: "oak" }), makeItem({ slug: "secret", availability: "hidden" }), makeItem({ slug: "gone", availability: "sold" })],
  [makeCategory()],
  { showPrices: false },
  "2026-10-01",
);

describe("lookupListItems", () => {
  it("returns public views for known visible slugs only, without prices when they are off", () => {
    const items = lookupListItems(["oak", "secret", "gone", "nope", 5], catalog);
    expect(items.map((i) => [i.slug, i.available])).toEqual([["oak", true], ["gone", false]]);
    expect(items[0].options[0].price).toBeNull();
  });
  it("ignores non-arrays and caps at 40", () => {
    expect(lookupListItems("oak", catalog)).toEqual([]);
    expect(lookupListItems(Array(60).fill("oak"), catalog)).toHaveLength(1);
  });
});
```

Run: `cd site && npx vitest run lib/request-list.test.ts lib/list-lookup.test.ts` → Expected: FAIL (modules missing).

- [ ] **Step 2: Implement**
  - `request-list.ts`: slug rule `ITEM_SLUG` from `catalog-validate` and length ≤ 60; `optionId` `null` or `/^[a-z0-9]{1,16}$/`; qty → `Math.round`, clamp 1–999 (non-finite → drop the entry); dedupe by `slug + optionId` (first wins); `slice(0, MAX_LIST)`; never keep extra fields. `addEntry(list, e, unique)`: existing → `qty = unique ? 1 : min(999, qty + e.qty)`; new → append (with `qty = unique ? 1 : e.qty`) only if `list.length < MAX_LIST`. `setEntryQty` clamps 1–999.
  - `list-lookup.ts`: dedupe slugs, first 40 strings, map through `catalog.items` (already public: hidden excluded) to `ListItemView` (`photo = photos[0] ?? null`, `available = availability === "available"`).
  - Route: parse JSON (400 on failure), `lookupListItems(body?.slugs, await getPublicCatalog())`, `NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } })`.

Run the tests → PASS.

- [ ] **Step 3: Commit** — `git commit -m "Request list v3 storage rules and a public lookup route"`

---

### Task 5: Catalog UI components

**Files (all new under `site/components/catalog/`):**
`ItemImage.tsx`, `PriceTag.tsx`, `ItemCard.tsx`, `AddButton.tsx`, `Shelf.tsx`, `FilterChips.tsx`, `SearchBox.tsx`, `DealsBand.tsx`, `Sheet.tsx`, `OptionPicker.tsx`, `OptionSheet.tsx`, `RequestListProvider.tsx`, `RequestListSheet.tsx`, `RequestListButton.tsx`, `ListBar.tsx`
Modify: `site/next.config.ts` (images), `site/app/layout.tsx` (provider), `site/components/SiteNav.tsx` (count button), `site/app/globals.css` (ink-muted AA, scrollbar-none utility)

**Interfaces:**
- Consumes: `PublicItem`, `PublicCategory`, `QUICK_FILTERS`, `catalogHref`, `CatalogQuery` (Task 3); `ListEntry` fns, `LIST_KEY`, `LEGACY_LIST_KEY`, `ListItemView` (Task 4); `QuantityInput`, `LeadForm` (`items: LeadRequestItem[]`, channel `rfq`).
- Produces (component contracts):
  - `ItemImage({ src, alt, sizes, priority?, className? })` — `next/image` `fill` + `object-cover` inside a relative box; no `src` → placeholder gradient div (`role="img"` `aria-label={alt}`).
  - `PriceTag({ item, size: "sm" | "lg" })` — `priceFrom` null → "למחיר — צרו קשר" (muted); min ≠ max or >1 priced option → "החל מ־₪min"; promo → price in clay-deep plus `<s>` was-price (`aria-label="במקום ₪…"`) of the cheapest option.
  - `ItemCard({ item, variant: "shelf" | "grid" | "deal", sizes })` — server component. Root `<article className="relative">`; a `<Link href={item.href}>` wraps image + text; badges top-start: promo `‎-{p}%` (+ ` · עד d.m` when `endsOn`) on clay-deep/white; ★ on soil/gold-bright; ✦ "דייר ותיק" for unique; "אזל" on ink-muted for sold. Text: name (bold), sub-line (`unique` → height/age; options > 1 → "N גדלים"; else first option `specHe`), `PriceTag`. `AddButton` absolutely positioned bottom-end over the image (outside the link). Pebble radius `rounded-[18px_18px_18px_48px]` on the image. Widths: shelf `w-[148px] md:w-[220px]`, deal `w-[250px] md:w-[280px]`, grid fills its cell.
  - `AddButton({ item, variant: "icon" | "full" })` — client. Hidden when `!available`. One option or unique → `add()` immediately; otherwise opens `OptionSheet`. Icon variant: 44×44 round card-colored button with "+", `aria-label="הוספה לרשימה — {name}"`.
  - `Shelf({ title, count, intro?, href, endLabel, children })` — section with h2 + count + "לקטגוריה ←" link (44px); a horizontal `overflow-x-auto snap-x snap-mandatory scroll-px-4` row with `tabIndex={0}` and `aria-label="{title} — גוללים הצידה"`; dashed end tile linking `href` ("כל {title}"); ‹ › buttons ≥ md via a tiny client `ShelfArrows` (scrollBy ±80% width).
  - `FilterChips({ categories, activeCategory?, query, base })` — two horizontally scrollable rows of 44px pill links: categories ("הכול" → `/catalog` with current filters; each → `categoryHref` with current filters) and quick filters (toggle in `query.filters`); active pills `bg-soil text-cream` + `aria-current="page"`/"✓".
  - `SearchBox({ action, query })` — `<form role="search" method="get" action={action}>`: 48px input `name="q"` (`maxLength=60`, `enterKeyHint="search"`, label "חיפוש בקטלוג"), hidden `f` input when filters exist, submit button "חיפוש" (44px).
  - `DealsBand({ deals })` — dark `bg-soil` band, `rounded-es-[84px]`, h2 "מבצעים חמים" in gold-bright, link "הכול ←" → `/catalog?f=sale`, horizontal row of `ItemCard variant="deal"`. Renders nothing for an empty list.
  - `Sheet({ open, onClose, title, children, footer? })` — client modal: `role="dialog" aria-modal aria-labelledby`; backdrop button closes; Esc closes; focus moves to the close button on open and returns to the opener on close; body scroll locked; `< md` bottom sheet (`inset-x-0 bottom-0 max-h-[90dvh] rounded-t-[28px]`, drag handle), `≥ md` side drawer (`inset-y-0 end-0 w-[420px]`); toggles `html.rfq-panel-open`.
  - `OptionPicker({ options, value, onChange, name })` — `<fieldset>` + legend "בחרו גודל"; each option a `<label>` with a visually hidden `<input type="radio">`, min-h 64px, label + spec on the start side, price on the end; selected: 2px clay-deep border.
  - `OptionSheet({ item, open, onClose })` — Sheet with OptionPicker (first option preselected) + QuantityInput (hidden for unique) + full-width clay-deep "הוספה לרשימה" button; on add → `add()` then close.
  - `RequestListProvider({ children })` — client context `useRequestList(): { entries, count, add(entry, info: {nameHe, unique}), setQty, remove, clear, open(), close(), isOpen, toast }`. Load on mount: `LIST_KEY` → `parseList`; if empty, `LEGACY_LIST_KEY` → `migrateLegacyList` (then remove the legacy key). Persist on change (try/catch). `add` shows a toast `{nameHe}` for 4 s. Renders `<RequestListSheet>`, the toast (fixed, `bottom-24` when a bar is visible, `aria-live="polite"`, text "נוסף לרשימה ✓ · {name}" + "לרשימה" button opening the sheet) and `<ListBar>`.
  - `RequestListSheet` — on open, `POST /api/catalog/lookup` with the entry slugs; entries whose item is missing are dropped from state; entries with `optionId: null` on a multi-option item resolve to the first option and are saved; rows: 60px photo, name, "גודל: {label} · ₪{price}" (price only when not null), qty stepper (not for unique; unique shows "עץ ייחודי · עץ {tagCode}"), remove button (44px, `aria-label="הסרה — {name}"`); intro "זו לא קנייה. שולחים את הרשימה — ונחזור אליכם עם הצעה מסודרת, כולל הובלה ונטיעה."; `LeadForm channel="rfq" items={entries→LeadRequestItem} submitLabel="שליחת הבקשה" messageLabel="משהו שכדאי שנדע? (לא חובה — למשל עיר, גישה למנוף)"`; success → `clear()`, close, toast "הבקשה נשלחה ✓ — נחזור אליכם בהקדם"; a WhatsApp link with the list text. Empty list → "הרשימה ריקה" + link to `/catalog`.
  - `RequestListButton` — in `SiteNav` next to "צרו קשר": 44px icon button (list icon), badge with count (gold-bright on soil) when > 0, `aria-label="רשימת הצעת מחיר — {n} פריטים"`; opens the sheet.
  - `ListBar` — fixed bottom bar on `/catalog*` when `count > 0` and the sheet is closed: soil pill, "רשימת הצעת מחיר · **{n} פריטים**" + clay-deep "לשליחה" button (opens the sheet); toggles `html.rfq-open`.
- `next.config.ts`: `images: { localPatterns: [{ pathname: "/uploads/**", search: "" }, { pathname: "/media/**", search: "" }], qualities: [75] }`.
- `globals.css`: `--color-ink-muted: #6e5f45` (AA on cream 5.6:1 and sand 5.0:1); `.no-scrollbar { scrollbar-width: none } .no-scrollbar::-webkit-scrollbar { display: none }`.

- [ ] **Step 1:** Build the components in dependency order (ItemImage → PriceTag → Sheet → OptionPicker → RequestListProvider (+Sheet/Button/ListBar/toast) → AddButton/OptionSheet → ItemCard → Shelf/FilterChips/SearchBox/DealsBand), wire the provider in `layout.tsx` around `SiteNav`, `main`, `SiteFooter`, and the button in `SiteNav`.
- [ ] **Step 2: Verify** — `cd site && npx tsc --noEmit && npx eslint components/catalog app/layout.tsx components/SiteNav.tsx && npx vitest run` → no errors, suite green. (Rendering is verified in Tasks 6–7 on real pages.)
- [ ] **Step 3: Commit** — `git commit -m "Catalog UI kit: cards, shelves, chips, deals band, sheets, option picker, request list"`

---

### Task 6: `/catalog` and category pages

**Files:**
- Rewrite: `site/app/catalog/page.tsx`, `site/app/catalog/[category]/page.tsx`
- Create: `site/lib/route-params.ts`, `site/lib/route-params.test.ts`
- Create: `site/components/catalog/ResultsGrid.tsx`
- Delete: `site/components/CatalogExplorer.tsx` (no longer used)

**Interfaces:**
- Produces: `decodeParam(raw: string): string | null` (`decodeURIComponent` in try/catch, then `normalize("NFC")`); `catalogMetadata(query: CatalogQuery, canonical: string, base: Metadata): Metadata` — adds `robots: { index: false, follow: true }` and `alternates.canonical` when `isFiltered(query)`; never puts `q` in title/description.
- `ResultsGrid({ items, emptyHref, emptyLabel })` — `grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-3 lg:grid-cols-4` of `ItemCard variant="grid"`; dashed end tile "רוצים לראות עוד? {emptyLabel} ←" when filters are active; empty state card with "לא מצאנו התאמה" + clear link + WhatsApp help.

- [ ] **Step 1: Failing test** — `site/lib/route-params.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { catalogMetadata, decodeParam } from "@/lib/route-params";

describe("decodeParam", () => {
  it("decodes Hebrew slugs and rejects malformed escapes", () => {
    expect(decodeParam(encodeURIComponent("עצי-זית"))).toBe("עצי-זית");
    expect(decodeParam("%E0%A4%A")).toBeNull();
  });
});

describe("catalogMetadata", () => {
  it("noindexes search/filter pages with a canonical bare path and keeps q out of the title", () => {
    const md = catalogMetadata({ q: "סוד", filters: ["sale"] }, "/catalog", { title: "קטלוג" });
    expect(md.robots).toEqual({ index: false, follow: true });
    expect(md.alternates?.canonical).toBe("/catalog");
    expect(JSON.stringify(md)).not.toContain("סוד");
    expect(catalogMetadata({ q: "", filters: [] }, "/catalog", { title: "קטלוג" }).robots).toBeUndefined();
  });
});
```

Run: `cd site && npx vitest run lib/route-params.test.ts` → FAIL (module missing). Implement → PASS.

- [ ] **Step 2: `/catalog`** — `searchParams` → `parseCatalogQuery`; `getPublicCatalog()`; header: h1 "קטלוג" + intro line (desktop) + `SearchBox`; `FilterChips`; not filtered → `DealsBand(deals)` + `catalogShelves` as `Shelf`s of `ItemCard variant="shelf"`; filtered → heading "תוצאות" + "N פריטים" + "ניקוי הסינון" link + `ResultsGrid(filterItems(items, query))`. `generateMetadata` via `catalogMetadata`. Empty catalog → friendly empty state.
- [ ] **Step 3: `/catalog/[category]`** — `decodeParam` (null → `notFound()`); category from `catalog.categories` (missing → `notFound()`); members = `categoryMembers`, filtered by the query; breadcrumbs (קטלוג / name); h1 name (veterans with ✦); `introHe` paragraph; `FilterChips` with `activeCategory`; `ResultsGrid`; `ItemList` JSON-LD of the unfiltered members (`url` absolute via `siteUrl()`); `generateStaticParams` from `catalog.categories`; `dynamicParams = true`; `revalidate = 60`; title `${name} — עצים בוגרים למכירה` (product categories: `${name} — ${siteName}`).
- [ ] **Step 4: Verify** — `npx tsc --noEmit`, `npx vitest run`; dev server: `/catalog`, `/catalog?f=sale`, `/catalog?q=אלון`, `/catalog/%D7%A2%D7%A6%D7%99-%D7%96%D7%99%D7%AA`, `/catalog/%E0%A4%A` (404), `/catalog/דיירים-ותיקים`; `node scratchpad/shot.mjs` at 375 and `--desktop`; overflow check 0.
- [ ] **Step 5: Commit** — `git commit -m "Store-like catalog: shelves, deals band, chips, quick filters, search; category pages from the DB"`

---

### Task 7: Tree and product pages

**Files:**
- Create: `site/lib/item-jsonld.ts`, `site/lib/item-jsonld.test.ts`
- Create: `site/components/catalog/ItemPage.tsx` (server), `ItemGallery.tsx` (client, replaces TreeGallery), `ItemPurchase.tsx` (client)
- Rewrite: `site/app/tree/[slug]/page.tsx`; Create: `site/app/product/[slug]/page.tsx`
- Delete: `site/components/TreeGallery.tsx`

**Interfaces:**
- Produces: `itemJsonLd(item: PublicItem, base: string): object` (Product: name, alternateName = speciesLatin for trees, description, image absolute URLs, category, sku = tagCode when unique; `offers` = `AggregateOffer {priceCurrency: "ILS", lowPrice, highPrice, offerCount, availability, priceValidUntil?}` only when `priceFrom` is not null); `breadcrumbJsonLd(trail: {name: string; path: string}[], base: string): object`; `findItemForRoute(catalog: PublicCatalog, rawSlug: string, kind: ItemKind): { item: PublicItem } | { redirect: string } | null`.
- `ItemPage({ item, catalog, settings })` — breadcrumbs (קטלוג / category / name); `ItemGallery`; badges (availability, ✦ unique, ★, promo); h1; Latin name (`dir="ltr"`, italic); description; `ItemPurchase`; specs `<dl>`: unique trees age/height/trunk/root-ball/requirements; `specLines`; selected option `specHe` (inside ItemPurchase); note box "המחיר הוא לפריט במשתלה. הובלה, מנוף ונטיעה תלויים במקום — הם מופיעים בהצעה המסודרת שנשלח לכם."; related items `Shelf` (same category, ≤ 8, excluding this one); JSON-LD scripts.
- `ItemPurchase({ item, whatsapp })` — OptionPicker when > 1 option (first preselected), QuantityInput (not for unique), chosen summary; on phone a sticky bottom bar (`fixed inset-x-0 bottom-0`, card background, top border): chosen label + total price (price × qty, or "צרו קשר למחיר"), clay-deep "+ הוספה לרשימה" (52px), WhatsApp icon link (52px, `aria-label="שאלה בוואטסאפ"`); ≥ md the same controls inline. Sold → no add; text "אזל כרגע — שאלו אותנו מתי יחזור" + WhatsApp. After add: the button shows "✓ נוסף · לרשימה" for 3 s (opens the sheet) and the toast appears above the bar. Page bottom padding so the bar never covers content; toggles `html.rfq-open`.

- [ ] **Step 1: Failing tests** — `site/lib/item-jsonld.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { breadcrumbJsonLd, findItemForRoute, itemJsonLd } from "@/lib/item-jsonld";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

const today = "2026-10-01";
const items = [
  makeItem({
    slug: "oak",
    photos: ["/media/a.jpg"],
    options: [
      { id: "s", labelHe: "קטן", specHe: "", price: 3900, sort: 0 },
      { id: "l", labelHe: "גדול", specHe: "", price: 6500, sort: 1 },
      { id: "x", labelHe: "ענק", specHe: "", price: null, sort: 2 },
    ],
    promo: { percent: 10, endsOn: "2026-10-31" },
  }),
  makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה" }),
];
const cats = [makeCategory(), makeCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", sort: 1 })];
const on = buildPublicCatalog(items, cats, { showPrices: true }, today);
const off = buildPublicCatalog(items, cats, { showPrices: false }, today);

describe("itemJsonLd", () => {
  it("aggregates priced options and carries the promo end", () => {
    const ld = itemJsonLd(on.items.find((i) => i.slug === "oak")!, "https://x.co") as Record<string, any>;
    expect(ld.offers).toMatchObject({
      "@type": "AggregateOffer",
      priceCurrency: "ILS",
      lowPrice: 3510,
      highPrice: 5850,
      offerCount: 2,
      priceValidUntil: "2026-10-31",
      availability: "https://schema.org/InStock",
    });
    expect(ld.image).toEqual(["https://x.co/media/a.jpg"]);
  });
  it("omits offers when prices are off", () => {
    expect(itemJsonLd(off.items.find((i) => i.slug === "oak")!, "https://x.co")).not.toHaveProperty("offers");
  });
  it("builds breadcrumbs with absolute URLs", () => {
    const ld = breadcrumbJsonLd([{ name: "קטלוג", path: "/catalog" }], "https://x.co") as Record<string, any>;
    expect(ld.itemListElement[0]).toEqual({ "@type": "ListItem", position: 1, name: "קטלוג", item: "https://x.co/catalog" });
  });
});

describe("findItemForRoute", () => {
  it("finds by kind, redirects a kind mismatch, and 404s unknown or malformed slugs", () => {
    expect(findItemForRoute(on, "oak", "tree")).toMatchObject({ item: { slug: "oak" } });
    expect(findItemForRoute(on, "drip", "tree")).toEqual({ redirect: "/product/drip" });
    expect(findItemForRoute(on, "oak", "product")).toEqual({ redirect: "/tree/oak" });
    expect(findItemForRoute(on, "nope", "tree")).toBeNull();
    expect(findItemForRoute(on, "%E0%A4%A", "tree")).toBeNull();
  });
});
```

Run: `cd site && npx vitest run lib/item-jsonld.test.ts` → FAIL (module missing). Implement → PASS.

- [ ] **Step 2: Pages** — `/tree/[slug]` and `/product/[slug]`: `findItemForRoute` → null `notFound()`, redirect → `permanentRedirect(target)` (308), else `<ItemPage>`; `generateStaticParams` from catalog items of that kind; `generateMetadata`: title `nameHe`, description from `descriptionHe` (first 155 chars) or a template, `alternates.canonical = item.href`, `openGraph.images` = first photo.
- [ ] **Step 3: Verify** — tsc, vitest; dev server `/tree/kermes-oak`, `/tree/ancient-olive-214`, `/product/kermes-oak` (→ 308 `/tree/kermes-oak`), `/tree/nope` (404); shots at 375/1280; walk: choose size → qty → add → header badge + toast visible inside the 375px viewport; open sheet; remove item; overflow 0.
- [ ] **Step 4: Commit** — `git commit -m "Item pages for trees and products: sizes, sticky add-to-list bar, related items, AggregateOffer JSON-LD"`

---

### Task 8: SEO, redirects, nav and footer

**Files:**
- Modify: `site/app/sitemap.ts`, `site/next.config.ts`, `site/app/layout.tsx`, `site/components/SiteNav.tsx`, `site/components/SiteFooter.tsx`
- Delete: `site/app/sales/page.tsx`
- Create: `site/lib/sitemap-entries.ts`, `site/lib/sitemap-entries.test.ts`

**Interfaces:**
- Produces: `catalogSitemapEntries(catalog: PublicCatalog, base: string): MetadataRoute.Sitemap` — category hrefs (priority 0.9) + item hrefs (0.7), absolute.

- [ ] **Step 1: Failing test** — `site/lib/sitemap-entries.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { catalogSitemapEntries } from "@/lib/sitemap-entries";
import { buildPublicCatalog } from "@/lib/public-catalog";
import { makeCategory, makeItem } from "@/lib/testing/fixtures";

describe("catalogSitemapEntries", () => {
  it("lists visible categories and items, never hidden ones", () => {
    const catalog = buildPublicCatalog(
      [makeItem({ slug: "oak" }), makeItem({ slug: "secret", availability: "hidden" }), makeItem({ slug: "gone", availability: "sold" })],
      [makeCategory()],
      { showPrices: true },
      "2026-10-01",
    );
    const urls = catalogSitemapEntries(catalog, "https://x.co").map((e) => e.url);
    expect(urls).toEqual([
      `https://x.co/catalog/${encodeURIComponent("צל-ונוי")}`,
      "https://x.co/tree/oak",
      "https://x.co/tree/gone",
    ]);
  });
});
```

(Adjust the category slug to the `makeCategory` default if it differs.) Run → FAIL; implement → PASS.

- [ ] **Step 2: Wire** — sitemap uses `catalogSitemapEntries(await getPublicCatalog(), BASE)` and drops `/sales`; `next.config.ts` redirects: `{ source: "/sales", destination: "/catalog?f=sale", statusCode: 301 }` and `/specialsalespromotions` → `/catalog?f=sale` (`statusCode: 301`); delete `app/sales/page.tsx`; layout `hasSales` = `catalog.items.some((i) => i.promo && i.availability === "available")`; SiteNav "מבצעים" links go to `/catalog?f=sale`; footer category column from `catalog.categories` (veterans first, by sort) and its sales link → `/catalog?f=sale`.
- [ ] **Step 3: Verify** — `curl -sI localhost:4200/sales` → `301` + `location: /catalog?f=sale`; `curl -s localhost:4200/sitemap.xml | grep -c "<url>"`; `curl -sI localhost:4200/olive-tree` → 308 to `/catalog/%D7%93…` which renders 200; `npm run build` passes (with the DB read-only).
- [ ] **Step 4: Commit** — `git commit -m "Sitemap from the public catalog, /sales 301 to the sale filter, nav/footer from DB categories"`

---

### Task 9: Visual QA, accessibility pass, docs

**Files:** Modify `QA-CHECKLIST.md`, `PLAN.md`.

- [ ] **Step 1:** Screens at 375 and 1280 (`shot.mjs`) for `/catalog`, `/catalog?f=sale`, `/catalog?q=זית`, a category page, `/tree/ancient-olive-214`, `/tree/kermes-oak`, the request-list sheet open (`--eval` clicking the header button), homepage (unchanged), `/visit`. Each: overflow 0; compare against the canvas boards; fix deviations.
- [ ] **Step 2:** Keyboard walk on desktop: chips, shelf rows (focusable, arrow scroll), card links, add buttons, sheet (focus moves in, Esc closes, focus returns). Check every new text color pair against AA.
- [ ] **Step 3:** `QA-CHECKLIST.md` — Phase 2 items: browse shelves on the phone (swipe rows), quick filters and search, category page, item page size → qty → add (see the badge + toast), sheet edit/remove, send a request (owner gets verified items with sizes and prices), an old list from before the update still shows, `/sales` lands on the sale filter, prices hidden when "הצגת מחירים" is off, the old-site links.
- [ ] **Step 4:** `PLAN.md` — mark B phase 2 done.
- [ ] **Step 5:** Full verification: `cd site && npx vitest run && npx tsc --noEmit && npm run lint && npm run build`.
- [ ] **Step 6: Commit** — `git commit -m "QA: phase 2 checklist, plan status"`
