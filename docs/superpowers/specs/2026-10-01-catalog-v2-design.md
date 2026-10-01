# Catalog v2 — design spec

**Status:** approved in conversation 2026-10-01 (mockups + technical design); this document is the written spec for review.
**Mockups:** https://claude.ai/artifact/Urbk7ppG5tvETiPZPSJ9Fv (canvas "Catalog v2 mockups")
- public: direction ב + A's quick filters, filtered state, product page, request list, homepage deals; phone + desktop
- admin: list, editor, categories, Telegram flow, desktop two-pane

**Roadmap:** PLAN.md → Roadmap v3, track B.

## 1. Goals

1. A catalog that browses like a store and still ends in a quote request (no online payment): items visible on arrival, quick filters, one card and one buying path everywhere.
2. "מבצעים חמים" replaces the veterans homepage section: promo items + owner-starred items ("★ בחירת המשתלה"), on the homepage and at the top of the catalog. Veterans stay as a one-of-a-kind badge/filter and a built-in shelf.
3. Sell non-tree products (irrigation, growing media, …) in the same catalog.
4. The owner edits everything from /admin (phone-friendly) and the field-level changes (promo, star, availability, price) from Telegram, each Telegram write behind the ✅ approval gate.
5. Replace the JSON file store with SQLite (row-level writes, transactions) and drop the drifted Supabase backend.

**Non-goals:** online payment/checkout, inventory counts, per-item price hiding, the 360° tour.

## 2. Data model (`site/lib/types.ts` — defined once, imported everywhere)

```ts
export type ItemKind = "tree" | "product";
export type Availability = "available" | "sold" | "hidden"; // במלאי / אזל / מוסתר

export interface ItemOption {
  id: string;          // stable within the item (nanoid-ish, [a-z0-9]{8})
  labelHe: string;     // "קטן" / "50 מ׳"; "" for single-price items
  specHe: string;      // "‎2.5 מ׳ · גוש 60 ל׳" — free text
  price: number | null;// ₪, whole shekels; null = "no price yet" (shown as "צרו קשר למחיר")
  sort: number;
}

export interface Promo {
  percent: number;     // 1–70
  endsOn?: string;     // YYYY-MM-DD, inclusive, Israel time; absent = until removed
}

export interface CatalogItem {
  slug: string;        // ^[a-z0-9]+(?:-[a-z0-9]+)*$, unique, stable
  kind: ItemKind;
  categorySlug: string;
  nameHe: string;
  descriptionHe: string;   // was storyHe; plain text
  aiNotesHe: string;       // shown to visitors through the chat assistant — labelled so in admin
  photos: string[];        // "/uploads/..." (legacy) or "/media/..." (lib/uploads)
  availability: Availability;
  starred: boolean;        // ★ בחירת המשתלה
  sort: number;
  options: ItemOption[];   // ≥ 1
  promo?: Promo;
  specLines: { k: string; v: string }[]; // products: "ספיקה: …"; trees may use too
  // tree-only (ignored for products)
  speciesLatin: string;
  unique: boolean;         // one-of-a-kind specimen ("דייר ותיק")
  tagCode: string;         // physical tag number, unique trees
  heightM?: number; trunkDiameterCm?: number; ageYears?: number; rootBallWeightKg?: number;
  requirementsHe: string;
}

export interface Category {
  slug: string;            // stable URL segment (Hebrew allowed: categorySlug rule), editable separately from name
  nameHe: string;
  kind: ItemKind;          // which shelf group / admin type
  introHe: string;         // category page intro (SEO), plain text
  sort: number;            // shelf order
  system?: "veterans";     // built-in: members = all unique trees; not assignable
}
```

**Lead items** (`lib/db/store.ts` → move to types.ts):
```ts
export interface LeadItem {
  itemSlug: string;
  itemName: string;      // server-resolved from the DB at submit time
  optionLabel?: string;  // server-resolved
  qty?: number;          // 1–999
  unitPrice?: number;    // server-resolved effective price (promo applied) at submit time
  legacyQty?: string;    // migrated old "qtyRange" text
}
```

### Rules (pure functions in `lib/catalog.ts`, unit-tested)
- `isPromoActive(item, now)`: percent 1–70 and (no `endsOn` or `now` ≤ end of `endsOn` in Asia/Jerusalem).
- `effectivePrice(option, item, now)`: `price` or, with an active promo, `round10(price × (1 − p/100))`; null stays null.
- `priceFrom(item, now)`: min effective price over options with a price; "החל מ־" when options differ.
- `isBuyable(item)`: availability `available`.
- `hotDeals(items, now, limit = 8)`: buyable ∧ (active promo ∨ starred); order: starred unique → starred → promo by percent desc.
- `veteransShelf(items)`: unique trees, availability ≠ hidden.
- Public visibility: `hidden` never rendered, never in search, sitemap, JSON-LD, chat-assistant tools; `sold` rendered with "אזל" and no add button (a question can still be asked).

## 3. Storage — SQLite

- Driver `better-sqlite3` (pinned exact version; Next.js externalizes it by default). Synchronous API inside the existing async `Repo` interface.
- File: `${DATA_DIR}/nursery.db` (`DATA_DIR` default `.data`), WAL mode, `foreign_keys=ON`, schema versioned with `PRAGMA user_version`.
- Tables: `categories`, `items`, `item_options` (FK cascade), `leads` (+ `lead_items` JSON column), `reminders`, `settings` (single JSON row), `guides`, `projects`, `testimonials` (current "quotes"), `clients`, `media` (single JSON row), `telegram_state`, `telegram_log` (capped 300), `telegram_convos`, `ai_feedback`, `analytics_paths(day, path, count)`, `analytics_visitors(day, hash)`.
- Repo: keeps the `Repo` interface shape (async) but becomes granular: `getItems/getItem/upsertItem(validated)/setItemStar/setItemAvailability/setItemPromo/setOptionPrice/deleteItem`, `getCategories/upsertCategory/reorderCategories`, inserts are inserts (no upsert-by-slug overwrite on create). Multi-row changes run in a transaction.
- **Migration** (`lib/db/migrate-json.ts`): on first start, if `nursery.db` is absent and `db.json` exists, import in one transaction, then rename `db.json` → `db.json.migrated-<date>` (kept). Mapping:
  - Tree → CatalogItem kind `tree`; `categoryHe` → category (created, kind tree, order = first appearance); `storyHe` → `descriptionHe`; `saleType: unique` → `unique: true`; `code` → `tagCode`.
  - `price` → one option (label "", price); `promoPrice < price` → `promo.percent = round((1 − promo/price) × 100)` (no end date).
  - `featured` → `starred`. Availability: unique+sold → `hidden`; stock+sold → `sold`; reserved/preorder → `available`.
  - Built-in category "דיירים ותיקים" (`system: veterans`, sort 0) with the current veterans intro.
  - Lead items `{treeSlug, treeName, qtyRange}` → `{itemSlug, itemName, legacyQty}`.
  - Analytics day maps → rows. Everything else 1:1.
- Backups: nightly `VACUUM INTO .data/backups/nursery-YYYY-MM-DD.db`, keep 14 (replaces the db.json copy). Off-site copy is track D.
- Removed: `lib/db/file-store.ts` (after migration code no longer needs it), `lib/db/supabase-store.ts`, `schema.sql`, `@supabase/supabase-js`.

## 4. URLs & SEO

| Path | Content |
|---|---|
| `/catalog` | search, category chips, quick filters, deals band, shelves (veterans first) |
| `/catalog/<category>` | filtered grid + category intro (`ItemList` JSON-LD); chips link here |
| `?f=sale` / `?f=star` / `?f=unique` | quick filters on either page (allowlist; combinable) |
| `?q=` | search (plain text, ≤ 60 chars, name/latin/category match) |
| `/tree/<slug>` | tree page (kept for existing rankings) |
| `/product/<slug>` | product page |
| `/sales` | 301 → `/catalog?f=sale`; old-site promo URL redirects straight there |

JSON-LD: `Product` + `AggregateOffer` (lowPrice/highPrice over priced options, `priceValidUntil` = promo end), `BreadcrumbList`; existing `<`-escaping kept. Sitemap: categories + all non-hidden items. Category slug changes in admin are rare; the old slug is not kept (owner warned in the UI).

## 5. Public UI (shared components in `site/components/catalog/`)

- `ItemCard` (variants: shelf, grid, deal), `Shelf` (horizontal snap carousel; ~2.4 cards visible on 375px; end tile "כל <קטגוריה>"; ‹ › buttons ≥ md; keyboard scrollable), `FilterChips` (links), `DealsBand` (dark band), `VeteranStoryCard`, `OptionPicker` (radio cards), `QuantityInput` (existing), `AddToListBar` (sticky on phone), `RequestList` (bottom sheet ≤ md, side drawer ≥ md) + header count button.
- Request-list state: client context + localStorage key `rfq-v3` `{slug, optionId, qty}[]`; migrates `rfq-v2` (`{slug, qty}` → first option). Submitting posts ids only (see §8).
- Homepage: "מבצעים חמים" section (story card for a starred veteran + promo cards with saving and end date) replaces the veterans/featured section and the gold sales shelf; hidden when `hotDeals` is empty. Nav "מבצעים" link follows `hotDeals.length > 0`.
- Photos via `next/image` with responsive `sizes` (local paths `/uploads/**`, `/media/**` allowed via `images.localPatterns`).
- Every new surface: 44px targets, AA contrast (filled buttons use clay-deep `#A85A32`; small muted text ≥ 4.5:1), interaction results visible within the 375px viewport (e.g. add-to-list shows the count bump + toast near the button).

## 6. Admin

- `/admin/catalog` (tabs: items · categories · promos), `/admin/catalog/<slug>` editor, `/admin/catalog/new`; `/admin/trees` redirects.
- Items list: search, filters (הכול · דורש תשומת לב · במבצע · ★ · אזל), per-row ★ and availability toggles (server actions). "Needs attention" = no photo, an option without price, promo ending ≤ 3 days, category with no intro.
- Editor sections: photos (first = main; upload via `saveImage`), details (kind, name, category, Latin name, description, "עץ ייחודי" switch revealing tag/height/trunk/age/root-ball), sizes & prices (add/remove/reorder), promo (% + optional end date + live preview), display (★, availability), AI notes (collapsed, labelled "גלוי ללקוחות דרך העוזר החכם"). Sticky save with unsaved-changes indicator.
- Categories: order (▲▼), name, slug (advanced), kind, intro; empty categories auto-hidden on the site; veterans category: intro + position only.
- Admin nav regrouped to 6: ראשי · קטלוג · פניות · תוכן ומדיה · עוזר ומזכיר · הגדרות.
- `app/admin/actions.ts` split by domain; catalog actions in `app/admin/catalog/actions.ts`.

## 7. Telegram secretary & chat assistant

- Shared tool loop `lib/ai/tool-loop.ts` (Anthropic + Gemini) used by both `assistant.ts` and `secretary.ts`.
- Secretary tools (all writes gated through `lib/approvals.ts`, plan/apply):
  - read: `search_catalog(query?, kind?)`, `list_deals()` ("מה במבצע עכשיו?")
  - gated: `update_item(item, option?, price?, availability?)`, `set_promo(item, percent | 0, ends_on?)`, `set_star(item, on)`, `create_item(kind, name, category, options[], …)`, `set_item_photo(item, photo, replace?)`
  - previews state resulting public prices per option (e.g. "קטן: ₪3,320 במקום ₪3,900").
- Chat assistant: `search_catalog` returns non-hidden items with kind, category, options (label, spec, effective price), promo (percent, end), availability text, care notes; guardrails unchanged (never invent stock/prices; quotes via contact).
- Item references from the model resolve by slug or unique name match; ambiguous → the tool returns candidates, never guesses.

## 8. Security

1. **Server-trusted lead items.** `/api/leads` accepts `items: {slug, optionId?, qty}[]` only (≤ 40). The server resolves name/option/effective price from the DB, drops unknown/hidden items, clamps qty 1–999. Client-supplied names/prices are ignored — they would otherwise reach owner notifications and the secretary's prompt.
2. **SQL.** Prepared statements with bound parameters only; no string-built SQL; sort/filter columns from fixed allowlists. `better-sqlite3` pinned; CI `npm audit` gate.
3. **One validation module** (`lib/catalog-validate.ts`) used by admin actions, Telegram tools and the migration: name 2–80, description ≤ 1500, AI notes ≤ 1500, intro ≤ 600, price integer 0–5,000,000, percent integer 1–70, `endsOn` valid date today…+365d, slugs by regex, ≤ 12 options, ≤ 12 photos (each `isUploadedPhoto`), spec lines ≤ 12 × 80 chars.
4. **Public inputs.** `?f=` allowlist, `?q=` plain text ≤ 60 (no regex built from input), category resolved by slug lookup; responses and assistant tools never include `hidden` items, internal fields, or anything beyond the public card data + care notes.
5. **Rendering.** All owner/visitor text rendered as React text (no `dangerouslySetInnerHTML`, no markdown in catalog fields); JSON-LD keeps the existing escaping.
6. **Admin.** Every new server action starts with `requireAdmin()`; uploads only via `saveImage` (signature-checked, 5 MB); destructive actions (delete item/category) require a confirm step and refuse to delete a non-empty category.
7. **Telegram.** New write tools are gated (single-use, expiring, chat-bound approvals); the percent cap and date checks also apply there; model-chosen item references must resolve unambiguously.
8. **Data at rest.** `nursery.db`, WAL/SHM files and backups live under `DATA_DIR` (never under `public/`); they contain customer PII → off-site backups encrypted (track D); the migrated `db.json` copy is treated the same.
9. **Caching.** Pages revalidate on every catalog write (`revalidatePath`) and at most every 60 s, so an expired promo disappears within a minute; promo checks always run server-side with Israel time.

## 9. Testing

- Unit (Vitest): promo activity/expiry boundaries (Israel midnight), `round10`, `effectivePrice`/`priceFrom`, `hotDeals` selection/order, validation module, lead item resolution (unknown/hidden/qty clamps), request-list storage migration v2→v3, approvals for each new tool (plan never writes; apply re-reads).
- Repo contract tests against a temp SQLite file (CRUD, transactions, cascade, granular setters).
- Migration test: fixture `db.json` (incl. promo, unique+sold, legacy lead items) → expected rows; idempotency (second start does nothing).
- Visual: `shot.mjs` at 375 and 1280 for catalog, category, tree, product, homepage, admin pages; overflow check.
- Owner QA items appended to `QA-CHECKLIST.md` per phase.

## 10. Phases (each ends working, tested, committed)

1. **Storage:** SQLite repo + migration + backups; site behaves exactly as before (adapter maps items back to the current UI); Supabase removed.
2. **Public catalog:** components, `/catalog`, category pages, tree/product pages, request list, lead resolution, SEO, redirects.
3. **Homepage deals** section + nav.
4. **Admin** catalog (list, editor, categories, promos tab, nav regroup, actions split).
5. **Telegram + chat assistant** tools on the shared loop.
6. **Cleanup & docs:** remove old components/types (`Tree`, `TreeCard`, `CatalogExplorer`), PLAN/QA updates.

## 11. Decisions (approved defaults)

Promo prices round to ₪10 · the list is called "רשימת הצעת מחיר" · no per-item price hiding (site-wide `showPrices` stays) · trees keep `/tree/` URLs · availability has three states (במלאי / אזל / מוסתר) · veterans are a built-in category whose members are the unique trees.
