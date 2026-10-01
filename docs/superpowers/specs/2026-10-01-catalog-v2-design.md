# Catalog v2 — design spec

**Status:** implemented 2026-10-01 (phases 1–6). Approved in conversation 2026-10-01 (mockups + technical design); security review folded in. Later owner decision the same day: "דיירים ותיקים" retired (see §1, §11).
**Mockups:** https://claude.ai/artifact/Urbk7ppG5tvETiPZPSJ9Fv (canvas "Catalog v2 mockups")
- public: direction ב + A's quick filters, filtered state, product page, request list, homepage deals; phone + desktop
- admin: list, editor, categories, Telegram flow, desktop two-pane

**Roadmap:** PLAN.md → Roadmap v3, track B.

## 1. Goals

1. A catalog that browses like a store and still ends in a quote request (no online payment): items visible on arrival, quick filters, one card and one buying path everywhere.
2. "מבצעים חמים" replaces the veterans homepage section: promo items + owner-starred items ("★ בחירת המשתלה"), on the homepage and at the top of the catalog. The "דיירים ותיקים" concept is retired (owner decision, 2026-10-01): no category, shelf, badge or filter — starred items and promos are enough.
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
  unique: boolean;         // one specific tree: quantity 1, own tag number and specs (no public name or badge)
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

Every item also carries `rev: number` (incremented on each write) for optimistic concurrency (§8.3).

### Rules (pure functions in `lib/catalog.ts`, unit-tested)
- "Today" = the Israel date as an `Intl` `en-CA` string (`YYYY-MM-DD`), compared as strings.
- `isPromoActive(item, today)`: percent 1–70 and (no `endsOn` or `today ≤ endsOn`).
- `effectivePrice(option, item, today)`: `price`, or with an active promo `min(price, max(1, roundPromo(price × (100 − p) / 100)))` in integer math, where `roundPromo` rounds to ₪10 for prices ≥ ₪100 and to ₪1 below; null stays null. Price 0 is invalid (null means "no price yet").
- `priceFrom(item, now)`: min effective price over options with a price; "החל מ־" when options differ.
- `isBuyable(item)`: availability `available`.
- `hotDeals(items, now, limit = 8)`: buyable ∧ (active promo ∨ starred); order: starred → promo by percent desc.
- Public visibility: `hidden` never rendered, never in search, sitemap, JSON-LD, chat-assistant tools; `sold` rendered with "אזל" and no add button (a question can still be asked).

## 3. Storage — SQLite

- Driver `better-sqlite3` (pinned exact version; Next.js externalizes it by default). Synchronous API inside the existing async `Repo` interface.
- File: `${DATA_DIR}/nursery.db` (`DATA_DIR` default `.data`), WAL mode, `foreign_keys=ON`, schema versioned with `PRAGMA user_version`.
- Tables: `categories`, `items`, `item_options` (FK cascade), `leads` (+ `lead_items` JSON column), `reminders`, `settings` (single JSON row), `guides`, `projects`, `testimonials` (current "quotes"), `clients`, `media` (single JSON row), `telegram_state`, `telegram_log` (capped 300), `telegram_convos`, `ai_feedback`, `analytics_paths(day, path, count)`, `analytics_visitors(day, hash)`.
- Repo: keeps the `Repo` interface shape (async) but becomes granular: `getItems/getItem/upsertItem(validated)/setItemStar/setItemAvailability/setItemPromo/setOptionPrice/deleteItem`, `getCategories/upsertCategory/reorderCategories`, inserts are inserts (no upsert-by-slug overwrite on create). Multi-row changes run in a transaction.
- **Opening the DB:** `busy_timeout` 5000, WAL, `secure_delete=ON`, `PRAGMA quick_check` at startup (fail loudly). Production opens with `fileMustExist` and never auto-seeds; development seeds from `data/*` only when the file is missing. `next build` never writes the DB (pages read with `readonly` if present, else render empty/static fallbacks).
- **Migration is an explicit step** (`npm run db:migrate`, `lib/db/migrate-json.ts`), never triggered by a request or the build. It holds an exclusive lock file, parses and validates `db.json` first (abort on any error, leaving `db.json` untouched), writes `nursery.db.tmp` in one transaction, verifies per-table source/target counts, then atomically renames to `nursery.db` and copies `db.json` → `backups/db.json.migrated-<date>` (rotated like other backups). Invalid rows are repaired and reported; leads are never dropped. Re-running when `nursery.db` exists is a no-op. Mapping:
  - Tree → CatalogItem kind `tree`; `categoryHe` → category (created, kind tree, order = first appearance); `storyHe` → `descriptionHe`; `saleType: unique` → `unique: true`; `code` → `tagCode`.
  - `price` → one option (label "", price); `priceMode: hidden` → option `price: null`; `promoPrice < price` → `promo.percent = round((1 − promo/price) × 100)` (no end date), dropped and reported if outside 1–70.
  - `featured` → `starred`. Availability: unique+sold → `hidden`; stock+sold → `sold`; reserved/preorder → `available`.
  - No built-in category (the "דיירים ותיקים" category created by the first migration is deleted by schema v3).
  - Lead items `{treeSlug, treeName, qtyRange}` → `{itemSlug, itemName, legacyQty, legacy: true}`; legacy names came from the client, so they stay under `customer_written` when shown to the secretary.
  - Analytics day maps → rows. Everything else 1:1.
- Backups: nightly `VACUUM INTO .data/backups/nursery-YYYY-MM-DD.db` + `quick_check` of the copy, keep 14 (replaces the db.json copy; old `db-*.json` backups join the rotation). Restore = stop the app, copy a backup over `nursery.db`, start — documented in the README. Off-site copy is track D.
- Concurrency: whole-collection setters (reminders, clients, testimonials, convos) become row operations; read-modify-write runs inside `db.transaction()` with no `await` inside; `items.category_slug` is an FK `ON UPDATE CASCADE ON DELETE RESTRICT`; changing a non-empty category's kind is refused.
- Removed: `lib/db/file-store.ts` (after migration code no longer needs it), `lib/db/supabase-store.ts`, `schema.sql`, `@supabase/supabase-js`.

## 4. URLs & SEO

| Path | Content |
|---|---|
| `/catalog` | search, category chips, quick filters, deals band, one shelf per category |
| `/catalog/<category>` | filtered grid + category intro (`ItemList` JSON-LD); chips link here |
| `?f=sale` / `?f=star` | quick filters on either page (allowlist; combinable) |
| `?q=` | search (plain text, ≤ 60 chars, name/latin/category match) |
| `/tree/<slug>` | tree page (kept for existing rankings) |
| `/product/<slug>` | product page |
| `/sales` | 301 → `/catalog?f=sale`; old-site promo URL redirects straight there |

JSON-LD: `Product` + `AggregateOffer` (lowPrice/highPrice over priced options, `priceValidUntil` = promo end), `BreadcrumbList`; existing `<`-escaping kept; offers omitted when `showPrices` is off or no option has a price. Sitemap: categories + all non-hidden items. Category slug changes in admin are rare; the old slug is not kept (owner warned in the UI).

- **Slugs:** item `^[a-z0-9]+(?:-[a-z0-9]+)*$` ≤ 60; category `^[א-תa-z0-9]+(?:-[א-תa-z0-9]+)*$` ≤ 50, NFC — the existing old-site 301 targets must remain valid. Route params are decoded in try/catch → 404 on failure. A `/tree` vs `/product` kind mismatch 308-redirects to the canonical path built from the DB slug.
- **Search/filter pages** (`?q`, `?f`) are `noindex` with a canonical link to the bare path; `q` never appears in `<title>`/meta. All redirects target fixed internal paths (no open redirect).

## 5. Public UI (shared components in `site/components/catalog/`)

- `ItemCard` (variants: shelf, grid, deal), `StoryCard`/`DealCard` (homepage), `Shelf` (horizontal snap carousel; ~2.4 cards visible on 375px; end tile "כל <קטגוריה>"; ‹ › buttons ≥ md; keyboard scrollable), `FilterChips` (links), `DealsBand` (dark band), `VeteranStoryCard`, `OptionPicker` (radio cards), `QuantityInput` (existing), `AddToListBar` (sticky on phone), `RequestList` (bottom sheet ≤ md, side drawer ≥ md) + header count button.
- Request-list state: client context + localStorage key `rfq-v3` `{slug, optionId, qty}[]`, parsed defensively (schema check, ≤ 40 entries, never stores contact details); migrates `rfq-v2` (`{slug, qty}` → first option). Submitting posts ids only (see §8).
- **One public shape:** `toPublicItem(item, settings, today)` is the only item shape passed to client components, JSON-LD, the sitemap and the chat assistant. It excludes `hidden` items and internal fields (`aiNotesHe` goes only to the assistant's care-notes field), and omits prices when `showPrices` is off. Server components never pass a full `CatalogItem` (or an unfiltered list) to a client component.
- Homepage: "מבצעים חמים" section (story card for the first starred tree with an age or height + promo cards with saving and end date) replaces the old veterans/featured section and the gold sales shelf; hidden when `hotDeals` is empty. Nav "מבצעים" link follows `hotDeals.length > 0` and points at the homepage section (`/#deals`).
- Photos via `next/image` with responsive `sizes` (local paths `/uploads/**`, `/media/**` allowed via `images.localPatterns`).
- Every new surface: 44px targets, AA contrast (filled buttons use clay-deep `#A85A32`; small muted text ≥ 4.5:1), interaction results visible within the 375px viewport (e.g. add-to-list shows the count bump + toast near the button).

## 6. Admin

- `/admin/catalog` (tabs: items · categories · promos), `/admin/catalog/<slug>` editor, `/admin/catalog/new`; `/admin/trees` redirects.
- Items list: search, filters (הכול · דורש תשומת לב · במבצע · ★ · אזל), per-row ★ and availability toggles (server actions). "Needs attention" = no photo, an option without price, promo ending ≤ 3 days, category with no intro.
- Editor sections: photos (first = main; upload via `saveImage`), details (kind, name, category, Latin name, description, "עץ יחיד (כמות 1)" switch revealing tag/height/trunk/age/root-ball), sizes & prices (add/remove/reorder), promo (% + optional end date + live preview), display (★, availability), AI notes (collapsed, labelled "גלוי ללקוחות דרך העוזר החכם"). Sticky save with unsaved-changes indicator.
- Categories: order (▲▼), name, slug (advanced), kind, intro; empty categories auto-hidden on the site.
- Admin nav regrouped to 6: ראשי · קטלוג · פניות · תוכן ומדיה · עוזר ומזכיר · הגדרות.
- `app/admin/actions.ts` split by domain; catalog actions in `app/admin/catalog/actions.ts`.

## 7. Telegram secretary & chat assistant

- Shared tool loop `lib/ai/tool-loop.ts` (Anthropic + Gemini) used by both `assistant.ts` and `secretary.ts`. Each caller passes its own tool list and executor; a call naming any tool outside that list is rejected.
- `search_catalog` returns ≤ 8 items with text truncated, whole result ≤ 6 KB (the daily cap counts messages, not tokens).
- Secretary tools (all writes gated through `lib/approvals.ts`, plan/apply):
  - read: `search_catalog(query?, kind?)`, `list_deals()` ("מה במבצע עכשיו?")
  - gated: `update_item(item, option?, price?, availability?)`, `set_promo(item, percent | 0, ends_on?)`, `set_star(item, on)`, `create_item(kind, name, category, options[], …)`, `set_item_photo(item, photo, replace?)`
  - previews state resulting public prices per option (e.g. "קטן: ₪3,320 במקום ₪3,900") and every field that will be written, in full (§8.4).
  - Telegram-created slugs are generated by the server; `create_item` requires an existing category.
- Chat assistant: `search_catalog` returns non-hidden items with kind, category, options (label, spec, effective price), promo (percent, end), availability text, care notes; guardrails unchanged (never invent stock/prices; quotes via contact).
- Item references from the model resolve by slug or unique name match; ambiguous → the tool returns candidates, never guesses.

## 8. Security

Reviewed by an independent security pass (2026-10-01); its MUST items are folded in below and in §2–§7.

1. **Server-trusted lead items.** One `resolveLeadItems()` serves every lead path. `/api/leads` accepts `items: {slug, optionId?, qty}[]` only (≤ 40). The server resolves name/option/effective price from the DB, drops unknown/hidden items, merges duplicates, clamps qty to integers 1–999; an unknown `optionId` keeps the item with no option and no price (never "the first option"). Client-supplied names/prices are ignored. For RFQ leads `interest` is built server-side. `sourcePage` must match a same-origin path pattern (`^/[^s]{0,200}$`, no scheme/host). Owner notifications show server-verified items separately from customer-written text.
2. **SQL.** Prepared statements with bound parameters only; no string-built SQL; sort/filter columns from fixed allowlists; search via JS filtering or `LIKE … ESCAPE`. `better-sqlite3` pinned; CI `npm audit` gate.
3. **Approve exactly what was previewed.** A gated plan stores the *resolved* target (`slug`, `optionId`), the item's `rev`, and the normalized values; apply re-validates and refuses if `rev` changed ("השתנה בינתיים — בקש שוב"). Admin saves submit `rev` and fail on mismatch instead of silently overwriting. Model-chosen references must resolve unambiguously (else the tool returns candidates).
4. **Complete previews.** Every gated preview shows every field it will write, in full: description, AI notes, spec lines, each option with its resulting public price, category, availability, star. Photo tools send the photo itself with the ✅ buttons. A preview that would not fit one Telegram message is refused with "use /admin". (The current `create_tree` preview omits AI notes and truncates the story — fixed now, ahead of phase 5.)
5. **One validation module** (`lib/catalog-validate.ts`) used by admin actions, Telegram tools and the migration: name 2–80, description ≤ 1500, AI notes ≤ 1500, intro ≤ 600, price integer 1–5,000,000 or null, percent integer 1–70, `endsOn` a valid date ≤ today+365 (a past date is cleared on save), slug rules (§4), ≤ 12 options, ≤ 12 photos (each `isUploadedPhoto`), spec lines ≤ 12 × 80 chars.
6. **Text hygiene.** All catalog and lead text is NFC-normalized and stripped of control characters and bidi overrides/isolates (U+202A–U+202E, U+2066–U+2069); LRM/RLM are kept. (Overrides can visually reorder prices in a Telegram preview.)
7. **Public data.** Only `toPublicItem()` crosses to clients, JSON-LD, sitemap and the assistant (§5); `showPrices` respected everywhere. `?f=` allowlist, `?q=` plain text ≤ 60. Test: a hidden item's name is absent from the catalog HTML and the RSC payload.
8. **Rendering.** Owner/visitor text rendered as React text only (no `dangerouslySetInnerHTML`, no markdown in catalog fields); JSON-LD keeps the existing escaping.
9. **Admin actions.** `requireAdmin` lives in `lib/admin-guard.ts`; `"use server"` files export only actions (helpers are `server-only` modules, since every export of a `"use server"` file is a public endpoint). Test: every exported action called without a session is rejected. Uploads only via `saveImage`. Destructive actions (delete item/category) need a confirm step; deleting a non-empty category is refused.
10. **AI tool isolation.** The shared loop rejects tool names outside the caller's list. Test: the visitor assistant cannot invoke any secretary tool.
11. **Data at rest.** `DATA_DIR` is an absolute path outside the app checkout and outside any Caddy `file_server` root in production (uploads live under it too); process umask 077 so the DB, `-wal`/`-shm` files and backups are 0600. They hold customer PII → off-site backups encrypted (track D).
12. **Freshness.** Every catalog write (admin, Telegram apply, migration) goes through one `publishCatalogChange()` that revalidates the root layout and the sitemap; pages otherwise revalidate within 60 s, so an expired promo disappears within a minute. Promo checks always run server-side on the Israel date.

Deferred to track D (business/ops decisions): lead retention/anonymization period, removing any Supabase data and keys if a project was ever created, Gemini only with a paid-tier key for the secretary (free-tier content may be used for training).

## 9. Testing

- Unit (Vitest): promo activity/expiry boundaries (Israel date), promo rounding incl. cheap items (never ₪0, never above the original), `effectivePrice`/`priceFrom`, text hygiene (bidi/control stripping), `hotDeals` selection/order, validation module, lead item resolution (unknown/hidden/qty clamps), request-list storage migration v2→v3, approvals for each new tool (plan never writes; apply re-reads and refuses on `rev` change; previews contain every written field), tool-loop isolation, every exported admin action rejects without a session, `toPublicItem` (hidden item absent from HTML/RSC payload).
- Repo contract tests against a temp SQLite file (CRUD, transactions, cascade, granular setters).
- Migration test: fixture `db.json` (incl. promo, `priceMode: hidden`, unique+sold, legacy lead items, an invalid row) → expected rows + report; counts verified; corrupt input aborts with `db.json` untouched; re-run is a no-op.
- Visual: `shot.mjs` at 375 and 1280 for catalog, category, tree, product, homepage, admin pages; overflow check.
- Owner QA items appended to `QA-CHECKLIST.md` per phase.

## 10. Phases (each ends working, tested, committed)

1. **Storage:** SQLite repo + explicit migration + backups; site behaves exactly as before (adapter maps items back to the current UI); Supabase removed.
2. **Public catalog:** components, `/catalog`, category pages, tree/product pages, request list, lead resolution, SEO, redirects.
3. **Homepage deals** section + nav.
4. **Admin** catalog (list, editor, categories, promos tab, nav regroup, actions split).
5. **Telegram + chat assistant** tools on the shared loop.
6. **Cleanup & docs:** remove old components/types (`Tree`, `TreeCard`, `CatalogExplorer`), PLAN/QA updates.

## 11. Decisions (approved defaults)

Promo prices round to ₪10 · the list is called "רשימת הצעת מחיר" · no per-item price hiding (site-wide `showPrices` stays) · trees keep `/tree/` URLs · availability has three states (במלאי / אזל / מוסתר) · "דיירים ותיקים" retired 2026-10-01 (no category, shelf, badge or filter; the one-of-a-kind attribute stays unnamed).
