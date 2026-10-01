# Catalog v2 — Phase 3: Homepage "מבצעים חמים" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The homepage's veterans/featured section and gold sales shelf become one "מבצעים חמים" section — a story card for a starred veteran plus promo cards showing the saving and end date — and the nav "מבצעים" link follows the same deals list.

**Architecture:** The section reads `getPublicCatalog().deals` (already `hotDeals` order, public-filtered). A pure `homeDeals(deals)` picks the story item (first starred unique tree) and the cards; a pure `dealPrice(item)` computes price / was / saving from the cheapest priced option. Server components render; the row reuses `ShelfRow`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-01-catalog-v2-design.md` (§1.2, §5 "Homepage", §10.3). Mockups: canvas boards HomeDeals (phone) and DesktopHome.

## Global Constraints

- Mobile-first 375px, 44px targets, AA contrast, no horizontal page scroll.
- Only `PublicItem` reaches the page; `showPrices` off → no price, was-price or saving lines (the % badge stays).
- Section hidden when the deals list is empty; the homepage keeps a link to the catalog either way.
- A "לכל המבצעים" link to `/catalog?f=sale` only when at least one deal has an active promo (a star-only list would land on an empty filter); otherwise the link goes to `/catalog`.
- Nav "מבצעים" shows when `deals.length > 0` and links to `/#deals`.
- No owner-editable text hardcoded beyond the section's fixed UI labels.

## Review Focus

1. Deals with only starred items (no promo) — no saving line, no sale link to an empty filter.
2. A starred veteran without `ageYears` — the story card's big number falls back to height, else is omitted (no "~undefined").
3. `showPrices` off — cards show name, badge and end date only.
4. Exactly one deal that is the story item — the row shows just the story card (no empty cards area), and the layout still fits 375px.
5. The nav link on the homepage itself scrolls to the section (anchor `#deals` with `scroll-mt` under the sticky header).

---

### Task 1: Deal display rules

**Files:** Create `site/lib/home-deals.ts`, `site/lib/home-deals.test.ts`

**Interfaces:**
- Produces: `homeDeals(deals: PublicItem[], limit = 6): { story: PublicItem | null; cards: PublicItem[] }`; `dealPrice(item: PublicItem): { price: number; was: number | null; save: number | null } | null`; `storyFigure(item: PublicItem): { value: string; label: string } | null`; `hasPromoDeal(deals: PublicItem[]): boolean`.

- [ ] **Step 1: Failing tests** — `site/lib/home-deals.test.ts`:

```ts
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
  it("lifts the first starred veteran into the story card", () => {
    const { story, cards } = homeDeals(build([olive, judas, star]).deals);
    expect(story?.slug).toBe("olive");
    expect(cards.map((c) => c.slug)).toEqual(["star", "judas"]);
  });
  it("without a starred veteran every deal is a card", () => {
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
```

Run: `cd site && npx vitest run lib/home-deals.test.ts` → Expected: FAIL (module missing).

- [ ] **Step 2: Implement** — `homeDeals`: story = first `unique && starred`; cards = the rest (order kept), `slice(0, limit)`. `dealPrice`: null when `priceFrom` is null; take the option whose price equals `priceFrom.min`; `save = was !== null ? was - price : null`. `storyFigure`: `ageYears` → `{ value: "~" + age, label: "שנה בשורות של מישהו" }`; else `heightM` → `{ value: String(h), label: "מטר של עץ בוגר" }`; else null. `hasPromoDeal`: some `promo !== null`.

Run → PASS. Commit: `git commit -m "Homepage deal rules: story pick, price and saving, story figure"`.

---

### Task 2: The "מבצעים חמים" section and nav

**Files:**
- Create: `site/components/catalog/HomeDeals.tsx` (server), `site/components/catalog/VeteranStoryCard.tsx`, `site/components/catalog/DealCard.tsx`
- Modify: `site/app/page.tsx` (replace the FEATURED TREES section's veterans grid / `VeteranSpotlight` / gold sales shelf with `<HomeDeals>`; keep the catalog `Gateway`; drop `repo.getTrees()`, `TreeCard`, `hasPromo`/`isOnSale` imports if unused)
- Modify: `site/app/layout.tsx` (`hasSales` → `hasDeals = catalog.deals.length > 0`), `site/components/SiteNav.tsx` (prop `hasDeals`, link `/#deals`)

**Interfaces:**
- Consumes: Task 1 functions; `ShelfRow`, `ItemImage`, `formatIls`, `promoEnds`.
- Produces: `HomeDeals({ deals }: { deals: PublicItem[] })`.

Contracts (mockups HomeDeals / DesktopHome):
- `HomeDeals`: `<section id="deals" className="scroll-mt-24">`, top `HorizonCurve` in sand; eyebrow "עכשיו במשתלה" (leaf, letter-spaced), h2 "מבצעים חמים", sub "מחירים מיוחדים לזמן מוגבל — ועצים שבחרנו במיוחד, כי שווה לראות אותם מקרוב."; desktop: the link pill sits beside the heading; phone: below the row. Row: `ShelfRow` with the story card first then `DealCard`s. Link pill (sand, pebble radius, 60px phone / 52px desktop): `hasPromoDeal` → "לכל המבצעים בקטלוג" `/catalog?f=sale`, else "לקטלוג המלא" `/catalog`; sub-line "N פריטים במבצע עכשיו" when promos exist. Renders nothing for an empty list.
- `VeteranStoryCard({ item })`: dark soil card, `rounded-[24px_24px_24px_84px]`; phone: 290px wide, photo 210px on top; desktop (md): 600×380, photo 290px on the start side. Badge "★ בחירת המשתלה" (gold-bright on soil text); `storyFigure` big number in gold-bright display font + label; name + "· עץ {tagCode}"; description clamped to 3 lines; outline link "בואו לראות אותו בשורות" (44px) to `item.href`. Whole card is not one link (the CTA is); image alt = name.
- `DealCard({ item })`: 200px phone / 276px desktop; image 250/270px tall, `rounded-[20px_20px_20px_60px]`; badge `-p%` (clay-deep, LTR island) or "★" when no promo; name links to `item.href` (stretched link); `dealPrice`: "**₪3,200** במקום <s>₪3,900</s>", "חוסכים ₪700" (leaf, bold), `promoEnds` line; prices off → only name + end date.
- Nav: `hasDeals` shows "מבצעים" → `/#deals` (desktop + drawer).

- [ ] **Step 1:** Build the three components; replace the homepage section; update layout + nav.
- [ ] **Step 2: Verify** — `npx tsc --noEmit`, `npx vitest run`, eslint on changed files; dev server: `/` at 375 and 1280 (`shot.mjs`): section visible, story card + cards swipe, no overflow; nav "מבצעים" → scrolls to `#deals`; with the current data: story = זית סורי עתיק (starred veteran), cards = חרוב מצוי (★), כליל החורש (-18%), תפוז ולנסיה (-10%).
- [ ] **Step 3:** `QA-CHECKLIST.md` phase 3 items; `PLAN.md` status.
- [ ] **Step 4: Commit** — `git commit -m "Homepage: מבצעים חמים — veteran story card and promo cards; nav follows the deals"`

---

### Task 3: Retire "דיירים ותיקים" (owner decision 2026-10-01)

Owner: "get rid of everything related to the term 'דיירים ותיקים' — starred items and promotions are enough."

**Interpretation (stated to the owner):** the term, the built-in category/shelf/page/chip, the "✦ דייר ותיק" badge and the "עץ ייחודי" quick filter leave the site and the AI/bot texts. The *one-of-a-kind* attribute (`unique`: quantity 1, tag number, per-tree specs) stays as an unnamed attribute, because removing it breaks those trees' pages and quotes.

**Changes:**
- `public-catalog.ts`: no `system` on `PublicCategory`; counts/members/shelves are plain per-category (unique trees sit on their own category shelf); categories with a legacy `system` value are ignored; `QuickFilter = "sale" | "star"`.
- `catalog.ts`: `hotDeals` order = starred (catalog order) → promos by percent desc; remove `VETERANS_CATEGORY`, `veteransShelf`.
- `home-deals.ts`: story card = first starred **tree** that has a story figure (age or height).
- Storage: schema v3 deletes `categories WHERE system IS NOT NULL` (the built-in category never holds items); `Category.system` leaves the type; `import.ts` stops creating it; `validateCategory` drops the system field.
- UI: remove badges/✦/chip; `RequestListSheet` shows "עץ מס׳ N" for unique trees; Gateway/meta copy; delete the unused `TreeCard`.
- Redirect: `/olive-tree` → `/catalog/עצי-זית`.
- AI/bot/admin labels: "דייר ותיק" → "עץ יחיד".
- Docs: spec §1/§2/§4/§5/§11, PLAN, QA.

**Tests (RED first):** public-catalog (categories, shelves, members, filters, legacy system row ignored), catalog-rules (hotDeals order), home-deals (story = starred tree with figure, not only unique), sqlite (schema v3 drops the built-in category), migrate-json (no veterans category created), items (system test removed).
