# Catalog v2 — Phase 4: Admin catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner manages the whole catalog from /admin on a phone: an items list with quick ★/stock toggles and a "needs attention" filter, a full item editor (photos, details, sizes & prices, promo with live preview, display, AI notes), categories (order, names, intros) and a promos tab — with safe, rev-checked saves; the admin nav is regrouped to six entries.

**Architecture:** Pure, tested rules in `lib/admin-catalog.ts` (form parsing → `validateItem`, slug suggestion, needs-attention reasons, list filters, promo preview). Writes go through new granular `Repo` methods and one `publishCatalogChange()` (`lib/catalog-publish.ts`) shared with the Telegram secretary. Server actions live in domain files (`app/admin/*/actions.ts`), each starting with `requireAdmin()` from `lib/admin-guard.ts`; a test calls every exported action without a session. The editor is one client component posting a single form (arrays as JSON hidden fields).

**Tech Stack:** Next.js 16 App Router (server actions, `useActionState`), React 19, TypeScript, Tailwind 4, better-sqlite3, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-01-catalog-v2-design.md` §6, §8.3, §8.5, §8.9, §8.12, §10.4. Mockups: AdminList, AdminEdit, AdminCategories, AdminDesktop.

## Global Constraints

- Phone first (375px): 44px targets, sticky save bar, no horizontal scroll; desktop (≥ lg) shows the items list beside the editor.
- Every server action starts with `requireAdmin()`; `"use server"` files export only async actions; helpers live in plain modules.
- Saves submit `rev`; a mismatch fails with "השתנה בינתיים — טענו את הדף מחדש" (never a silent overwrite). Quick toggles (★, stock) are single-field setters.
- All catalog input passes `validateItem` / `validateCategory` (text hygiene, limits). Photos only via `saveImage`; the photo list accepts only `isUploadedPhoto` paths.
- Every catalog write calls `publishCatalogChange()` (root layout + sitemap).
- Deleting needs a confirm step; deleting a non-empty category is refused with a clear message.
- No "דיירים ותיקים" anywhere; the one-of-a-kind attribute is labelled "עץ יחיד (כמות 1)".

## Review Focus

1. Two tabs/devices editing the same item — the second save is refused with the reload message, and nothing is lost silently.
2. A new item whose name is Hebrew-only — it still gets a valid, unique ASCII slug.
3. An action called directly (no session, crafted form) — rejected before any write.
4. Removing the last size, or a price of 0 / "abc" — a clear validation message, the form keeps what was typed.
5. Category reorder and kind change on a non-empty category — order persists; the kind change is refused with a message.

---

### Task 1: Repo writes and one publish function

**Files:** Modify `site/lib/db/store.ts`, `site/lib/db/sqlite-store.ts`, `site/lib/db/sqlite-store.test.ts`; Create `site/lib/catalog-publish.ts`; Modify `site/lib/secretary.ts` (use it).

**Interfaces — Produces:** `Repo.insertItem(item: Omit<CatalogItem,"rev">): Promise<CatalogItem>`, `updateItem(item: CatalogItem): Promise<CatalogItem>` (rev-checked; throws `ItemConflictError`), `setItemStar(slug, on)`, `setItemAvailability(slug, a)`, `setItemPromo(slug, promo | undefined)`, `deleteItem(slug)`, `upsertCategory(c)`, `deleteCategory(slug)` (throws `CategoryInUseError`), `reorderCategories(slugs)`; `publishCatalogChange(): void` (revalidates `/` layout and `/sitemap.xml`, never throws).

- [ ] **Step 1: Failing test** (sqlite-store.test.ts):

```ts
describe("catalog writes", () => {
  it("inserts, updates with rev, toggles and deletes through the store", () => {
    const s = store();
    s.upsertCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", introHe: "", sort: 0 });
    const { rev: _r, ...draft } = makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה" });
    const saved = s.insertItem(draft);
    expect(saved.rev).toBe(1);
    expect(s.updateItem({ ...saved, nameHe: "ערכת טפטוף" }).rev).toBe(2);
    expect(() => s.updateItem({ ...saved, nameHe: "ישן" })).toThrow(ItemConflictError);
    expect(s.setItemStar("drip", true).starred).toBe(true);
    expect(s.setItemAvailability("drip", "sold").availability).toBe("sold");
    expect(s.setItemPromo("drip", { percent: 15 }).promo).toEqual({ percent: 15 });
    expect(() => s.deleteCategory("השקיה")).toThrow(CategoryInUseError);
    s.deleteItem("drip");
    s.deleteCategory("השקיה");
    expect(s.getCategories().map((c) => c.slug)).not.toContain("השקיה");
  });
});
```

Run → FAIL (`insertItem` not a function). Implement the methods as direct mappings onto `createItemRepo`; `catalog-publish.ts`:

```ts
import { revalidatePath } from "next/cache";
/** Every catalog write (admin, Telegram, …) makes public pages fresh at once. */
export function publishCatalogChange(): void {
  try {
    revalidatePath("/", "layout");
    revalidatePath("/sitemap.xml");
  } catch (e) {
    console.error("revalidate after catalog change failed:", e);
  }
}
```

`secretary.ts` drops its private copy and imports this one. Run → PASS. Commit.

---

### Task 2: Admin catalog rules

**Files:** Create `site/lib/admin-catalog.ts`, `site/lib/admin-catalog.test.ts`

**Interfaces — Produces:**
```ts
export type AdminFilter = "all" | "attention" | "sale" | "star" | "sold";
export const ADMIN_FILTERS: { key: AdminFilter; labelHe: string }[];
export function parseItemForm(form: FormData): CatalogItem; // raw draft for validateItem (rev from the form, 0 for new)
export function suggestItemSlug(nameHe: string, speciesLatin: string, taken: Set<string>): string;
export function newOptionId(): string; // [a-z0-9]{8}
export function attentionReasons(item: CatalogItem, category: Category | undefined, today: string): string[];
export function filterAdminItems(items: CatalogItem[], categories: Category[], q: string, f: AdminFilter, today: string): CatalogItem[];
export function promoPreview(item: Pick<CatalogItem, "options">, percent: number, today: string): string[]; // "קטן: ₪3,780 במקום ₪4,200"
```
Form fields: `slug`, `rev`, `kind`, `nameHe`, `categorySlug`, `speciesLatin`, `descriptionHe`, `aiNotesHe`, `unique` ("on"), `tagCode`, `heightM`, `trunkDiameterCm`, `ageYears`, `rootBallWeightKg`, `requirementsHe`, `starred` ("on"), `availability`, `sort`, `promoPercent`, `promoEndsOn`, and JSON fields `options`, `specLines`, `photos`.

- [ ] **Step 1: Failing tests** — `site/lib/admin-catalog.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  attentionReasons,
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
```

Run → FAIL (module missing). Implement (`formatIls` for prices; `effectivePrice` for the preview; `attentionReasons` "גודל אחד בלי מחיר" / "N גדלים בלי מחיר"; promo days = date difference of `endsOn` and `today` via `Date.UTC`, flagged when 0–3; `filterAdminItems` q matches `nameHe`, `tagCode`, `speciesLatin`; `suggestItemSlug` lowercases Latin, non `[a-z0-9]` → "-", trims, caps at 56 before the suffix). Run → PASS. Commit.

---

### Task 3: Guard every admin action; split actions by domain

**Files:**
- Modify `site/lib/admin-guard.ts` (add `requireAdmin()` — same rule as the page guard, for actions)
- Create `site/app/admin/login/actions.ts` (login, logout — the only public actions), `site/app/admin/leads/actions.ts`, `site/app/admin/content/actions.ts` (media, guides, projects, quotes, clients), `site/app/admin/settings/actions.ts` (settings, Telegram, AI), `site/app/admin/catalog/actions.ts` (Task 4–6 actions)
- Delete `site/app/admin/actions.ts` (legacy tree actions go with the legacy page in Task 6)
- Update every admin page/component import
- Create `site/app/admin/actions-guard.test.ts`

- [ ] **Step 1: Failing test** — `site/app/admin/actions-guard.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), isAuthenticated: async () => false, isConfigured: () => true }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const writes = vi.fn();
vi.mock("@/lib/db", () => ({ repo: new Proxy({}, { get: () => (...a: unknown[]) => { writes(...a); return Promise.resolve(undefined); } }) }));

const modules = {
  leads: () => import("@/app/admin/leads/actions"),
  content: () => import("@/app/admin/content/actions"),
  settings: () => import("@/app/admin/settings/actions"),
  catalog: () => import("@/app/admin/catalog/actions"),
};

beforeEach(() => writes.mockClear());

describe("admin actions without a session", () => {
  for (const [name, load] of Object.entries(modules)) {
    it(`${name}: every export is an action that redirects to login before touching data`, async () => {
      const mod = await load();
      const exports = Object.entries(mod);
      expect(exports.length).toBeGreaterThan(0);
      for (const [fn, action] of exports) {
        expect(typeof action, fn).toBe("function");
        await expect((action as (...a: unknown[]) => Promise<unknown>)(new FormData(), new FormData()), fn).rejects.toThrow(/REDIRECT \/admin\/login/);
      }
      expect(writes).not.toHaveBeenCalled();
    });
  }
});
```

Run → FAIL (modules missing). Move actions (code unchanged except the guard import), add `requireAdmin()` as each action's first line, then run → PASS. Also `npx tsc --noEmit` clean. Commit.

---

### Task 4: Items list (`/admin/catalog`)

**Files:** Create `site/app/admin/catalog/page.tsx`, `site/components/admin/catalog/CatalogTabs.tsx`, `ItemRow.tsx`, `StarToggle.tsx`, `StockToggle.tsx`; actions `toggleStarAction(slug, on)`, `setStockAction(slug, availability)` in `app/admin/catalog/actions.ts`.

Contracts (mockup AdminList):
- `?tab=items|categories|promos` (default items); tab bar = three links styled as a segmented control with counts; h1 "קטלוג" + "+ פריט חדש" (clay-deep, → `/admin/catalog/new`).
- Items tab: GET search form (`q`, keeps `f`), filter chips (`ADMIN_FILTERS` with the attention count), list of `ItemRow`: 60px photo or dashed "חסרה תמונה", name, meta (category · "N גדלים" · "עץ יחיד · עץ N" · "מוצר"), price from (`priceFrom`, raw prices), promo badge, first attention reason in clay-deep; end column: ★/☆ toggle (44px, `aria-pressed`) and במלאי/אזל switch (`role="switch"`), both tiny forms posting the actions with `useFormStatus` pending state. Hidden items show "מוסתר" instead of the switch.
- Each action: `requireAdmin()`, validate slug exists, setter, `publishCatalogChange()`, `revalidatePath("/admin/catalog")`.

- [ ] Steps: build; verify at 375/1280 (`shot.mjs` after logging in is not scriptable — verify with an authenticated cookie created by a dev-only script `scripts/dev-admin-cookie.mjs` that prints a session cookie using `createSession` logic, or log in manually and pass `--eval` to set `document.cookie` — see Task 7 note); tsc/vitest; commit.

---

### Task 5: Item editor (`/admin/catalog/[slug]`, `/admin/catalog/new`)

**Files:** Create `site/app/admin/catalog/[slug]/page.tsx`, `site/app/admin/catalog/new/page.tsx`, `site/components/admin/catalog/ItemEditor.tsx` (client), `PhotoManager.tsx`, `SizesEditor.tsx`, `PromoFields.tsx`, `Switch.tsx`, `ItemsSidebar.tsx` (server, lg only); actions `saveItemAction(prev, formData)` (useActionState → `{ errors?: string[] }` or redirect), `uploadItemPhotoAction(formData) → { url } | { error }`, `deleteItemAction(formData)`.

Contracts (mockups AdminEdit / AdminDesktop):
- Sections in cards: תמונות (thumbs 96px, first = "ראשית", ▲▼/remove per photo, "+ תמונה" file input `accept="image/*"` → upload action → appended; max 12), פרטים (kind segmented עץ / מוצר; name; category select filtered by kind; Latin name `dir="ltr"`; description; for trees the switch "עץ יחיד (כמות 1)" revealing tag/height/trunk/age/root-ball/requirements), גדלים ומחירים (rows label/spec/price, add/remove/reorder, ≥1; empty price allowed = "אין מחיר עדיין"), מבצע (switch; % + optional end date `type="date"`; live `promoPreview` lines + "אחרי התאריך המבצע יורד לבד"), הצגה באתר (★ switch; availability segmented במלאי/אזל/מוסתר), `<details>` "מידע לעוזר החכם" with the note "גלוי ללקוחות דרך העוזר החכם", מפרט נוסף (spec lines k/v, ≤12), "מתקדם" (slug, readonly once saved, with "שינוי הכתובת שובר קישורים קיימים").
- Sticky bottom bar: "● שינויים לא שמורים" when the serialized form differs from the initial snapshot; "שמירה" (clay-deep, 50px); errors listed above the bar (`role="alert"`); `beforeunload` warning while dirty.
- Save: `requireAdmin()`, `parseItemForm`, new items get `suggestItemSlug` when the slug is empty, `validateItem`, insert (new) or `updateItem` (rev) → `ItemConflictError` → error "השתנה בינתיים — טענו את הדף מחדש"; photos must all pass `isUploadedPhoto`; `publishCatalogChange()`; redirect to `/admin/catalog/<slug>?saved=1` (toast via `AdminToaster`).
- Delete: two-step button ("מחיקה" → "למחוק סופית?" confirm) → `deleteItemAction` → redirect `/admin/catalog`.
- Desktop ≥ lg: `ItemsSidebar` (compact list, active highlighted) beside the editor.

- [ ] Steps: build; tsc/vitest; manual walk at 375 and 1280 (add size, remove, promo preview updates, unsaved indicator, save, conflict by saving a stale tab); commit.

---

### Task 6: Categories and promos tabs; legacy trees page retired

**Files:** Create `site/components/admin/catalog/CategoriesTab.tsx`, `PromosTab.tsx`; actions `saveCategoryAction`, `addCategoryAction`, `moveCategoryAction(slug, dir)`, `deleteCategoryAction`, `setPromoAction(slug, percent, endsOn)`; Delete `site/app/admin/trees/page.tsx`; `next.config.ts` redirect `/admin/trees` → `/admin/catalog` (permanent).

Contracts (mockup AdminCategories):
- Categories: hint "הסדר כאן הוא סדר המדפים בקטלוג. הפתיח מופיע בראש עמוד הקטגוריה — וגם עוזר לגוגל."; per category: ▲▼ (44px), name, kind label (עצים / מוצרים), count ("ריקה — לא מוצגת" when 0), intro textarea, advanced slug, save; "+ קטגוריה" form (name, kind) → slug via `toCategorySlug`; delete (confirm) refused for non-empty ("יש בקטגוריה N פריטים — העבירו אותם קודם"); kind change on a non-empty category refused (`CategoryInUseError`).
- Promos: items with a promo (active first, then expired with "נגמר"), each with % and end-date inputs + "עדכון" and "הסרה"; validation via `validateItem` rules for promo (1–70, date ≤ today+365).

- [ ] Steps: build; tsc/vitest; manual walk; commit.

---

### Task 7: Admin nav (six entries), hubs, dashboard

**Files:** Modify `site/app/admin/layout.tsx` (nav: ראשי · קטלוג · פניות · תוכן ומדיה · עוזר ומזכיר · הגדרות; phone: hamburger drawer with the same entries, 44px rows); Create `site/app/admin/content/page.tsx` (hub cards → מדיה, המלצות, מדריכים, פרויקטים) and `site/app/admin/assistant/page.tsx` (→ עוזר חכם, מזכיר טלגרם); `site/app/admin/page.tsx` counts from `repo.getItems()`; active entry highlighted by pathname (small client `AdminNav`).

- [ ] Steps: build; verify drawer at 375; tsc/vitest/eslint on changed files; commit.

---

### Task 8: QA and docs

- [ ] Screens at 375/1280 of list, editor, categories, promos (logged in).
- [ ] `QA-CHECKLIST.md` phase 4 items; `PLAN.md` status.
- [ ] Full verification: vitest, tsc, eslint (changed files), `npm run build`.
- [ ] Commit.
