# Catalog v2 — decisions made during implementation

Every judgment call made while building phases 2–6 without stopping to ask, and every review finding that was consciously deferred. Phase 1's list was reported when it merged. Each decision names its cost if it turns out wrong.

## Phase 2 — Public catalog

### Decisions
- plan gives UI components as contracts, not full JSX — the plan author executes it inline; logic + tests are in full — cost if wrong: a component detail decided at build time instead of plan time.
- chat route sourcePage also goes through safeSourcePage (spec §8.1 "sourcePage must match a same-origin path" — applies to every lead path) — cost if wrong: none, "/" fallback.
- lint gate = changed files only; `npm run lint` on main already has 34 pre-existing errors (unescaped quotes in admin pages, impure render in admin/page.tsx) outside this plan's files — cost if wrong: Task 9 "npm run lint passes" is read as "no new lint errors".
- QUICK_FILTERS order is ★, במבצע, עץ ייחודי (approved mockup) not sale-first (plan) — catalogHref test expectation changed to f=star,sale — cost if wrong: URL param order only.
- added lib/format.ts (formatIls by hand — server/client ICU can differ; promoEnds/promoBadge; itemSubline) with tests — display helpers the cards need; not in the plan — cost if wrong: none.
- added reconcileList (pure, tested) — the sheet drops gone/lost-size entries and gives rfq-v2 entries the first size (Review Focus 1) — cost if wrong: a stale size entry is dropped rather than reset.
- request-list form has 3 fields (name, phone, notes; withEmail=false) per approved Basket mockup + CLAUDE.md "three-field forms max" — cost if wrong: RFQ leads carry no email; the owner replies by phone/WhatsApp (send_quote_email needs an email).
- list state via useSyncExternalStore over localStorage (list-store.ts) instead of useEffect+setState — repo lint forbids set-state-in-effect; also syncs across tabs — cost if wrong: none.
- AddButton shows ✓ and opens the list when the item is already listed (no accidental duplicates); bottom ListBar only < lg on /catalog* (desktop uses the header count) — cost if wrong: desktop has no bottom bar.
- fixed pre-existing set-state-in-effect lint error in SiteNav (drawer state derived from pathname) since the file was touched; header CTA + LeadForm submit moved to clay-deep for AA — cost if wrong: none.
- malformed %-escape in a category URL gets Next's own 400 before our code runs (decodeParam covers the rest) — not a 500 — cost if wrong: none.
- mobile header tightened (gap-x-2 px-3, logo h-10 < sm) — the new list button pushed it to 400px at 375 (horizontal overflow on every page) — cost if wrong: slightly tighter header on phones.
- added ChipScroller (active chip scrolled into view in its row) and ShelfRow arrows only while more to scroll — both found in the 375/1280 visual pass — cost if wrong: none.
- shared ItemPage/ItemRoute in components/catalog (both routes are 15-line wrappers); requirementsHe shown for every item (was unique-only), it's public care info — cost if wrong: one extra spec row on stock items.
- /specialsalespromotions keeps the old-site map's permanent (308) like its siblings, target changed to /catalog?f=sale; only this site's own /sales is an explicit 301 — cost if wrong: none (search engines treat 308 as 301).
- page-view tracker allowlist gains /product/<slug> and drops /sales (now a redirect), and reads known pages from the public catalog (hidden items no longer counted) — test added — cost if wrong: none.

### Deferred (minor)
- nav sales-link active state is a literal false (#10 — phase 3 rewrites the nav link)
- /visit builds itemNames from repo.getItems() instead of getPublicCatalog() (#11)
- duplicate React key in ItemPage spec rows when two labels repeat (#13)
- sheet row name link is ~20px tall (#14)
- opening the list from the toast loses the return-focus target (#15)
- category shelf count includes unique trees shown on the veterans shelf (#16)
- a category emptied in admin 404s and breaks its old-site redirect (#17 — revisit in phase 4 admin)
- sheet/LeadForm code loads on every page (consider next/dynamic) (#18)

## Phase 3 — Homepage deals; 'דיירים ותיקים' retired

### Decisions
- nav 'מבצעים' links to /#deals (the homepage section shows exactly hotDeals; /catalog?f=sale would be empty for star-only deals) — spec says the link follows hotDeals.length — cost if wrong: one href.
- Task 2+3: Ruling: owner asked mid-phase (2026-10-01) to remove "דיירים ותיקים" entirely; added Task 3 to this plan; tasks 2 and 3 touch the same files, committed together — cost if wrong: one combined commit.
- kept the one-of-a-kind `unique` attribute (qty 1, tag number, per-tree specs) unnamed — removing it would break those trees' pages and quotes; stated to the owner — cost if wrong: a later removal of the attribute + its admin switch.
- story card = first starred tree with an age or height (was: starred veteran); /olive-tree old-site redirect → /catalog/עצי-זית; Gateway sub-line built from real categories (was hardcoded) — cost if wrong: copy only.

### Deferred (minor)
- pill count / sale link use the capped deals list (8) instead of the catalog-wide promo count (#4)
- "✦" left in the legacy /admin/trees edit form (#5 — page deleted in phase 4)
- dead `system` filter in buildPublicCatalog (#6)
- Gateway sub-line has no fallback when there are no categories (#7)
- spec §5 / PLAN still name VeteranStoryCard / "veteran story cards" (#8)

## Phase 4 — Admin catalog

### Decisions
- admin screenshots use a locally minted session cookie (scratchpad admin-cookie.cjs, value never printed or committed) — cost if wrong: none outside this machine.
- attentionReasons also flags an expired promo ('המבצע הסתיים — אפשר להסיר') and says 'אין מחיר' for a single-price item — test added — cost if wrong: one extra reason.
- legacy tree actions moved to app/admin/trees/actions.ts (in the guard test) until Task 6 deletes the legacy page; toggleStar/setStock created here so the catalog module exists for the guard test; shared num() → lib/form-values.formNumber (a 'use server' file may export only actions) — cost if wrong: none.
- the categories and promos tabs (plan Task 6) were built together with the list (Task 4) — the page renders all three; Task 6 keeps the legacy-page removal + redirect — cost if wrong: none.
- category slug rename = repo.renameCategory (UPDATE … items follow by FK cascade; taken slug fails on the PK) with a test; tab forms report outcomes via fixed ?msg= codes (nothing user-typed in the URL) — cost if wrong: none.
- photos are shrunk in the browser to ≤2000px JPEG before upload (phone photos exceed the 5MB cap) — falls back to the original file — cost if wrong: slightly smaller originals.
- switching "עץ יחיד" off keeps tag/age/height/trunk/root-ball as hidden fields (not shown, not lost) — cost if wrong: leftover values on stock trees (public pages already ignore them).
- deleted app/admin/trees (page + actions) and lib/admin-legacy-form.test.ts (it guarded the legacy form only); /admin/trees 308 → /admin/catalog; fixed the pre-existing react-hooks/purity error in admin/page.tsx while touching it (Date.now moved into a helper) — cost if wrong: none.
- PublicOnly (client, pathname) hides the site header, footer, visitor chat and page-view beacon on /admin — they had always rendered there; the accessibility widget stays everywhere — cost if wrong: none.
- Final: fixed #3 in-app navigation — browser: clean editor navigates; dirty + confirm=false stays; confirm=true leaves (capture-phase link guard). Ruling: the phone's back gesture is not intercepted (App Router can't cancel popstate) — cost if wrong: typed edits lost on a back swipe

### Deferred (minor)
- admin drawer — tapping the current area keeps it open; .grainy (unlayered position:relative) beats `absolute` so the panel isn't full height; no Escape/focus handling
- an item slug "new" collides with /admin/catalog/new
- category forms lose typed text on a validation redirect; newSlug not lowercased
- promo-invalid message doesn't mention a past date; setPromoAction validates the whole item
- two concurrent new-item saves with the same suggested slug → uncaught UNIQUE error (500)
- QA-CHECKLIST conflict wording differs from the real message; ledger said the a11y widget stays on /admin (it already hides itself there)

## Phase 5 — Telegram and site chat tools

### Decisions
- create_item suggests only categories of the item's kind (a product is never offered tree categories) — test expectation narrowed to ['השקיה'] — cost if wrong: none.
- the visitor's search_catalog executor (plan Task 4) moved here because the tool rename lands with the shared loop; searchForVisitor gained a catalog_overview on no match (the old tool listed available trees so the assistant can suggest an alternative) — test added — cost if wrong: none.
- when the secretary is set to a Gemini model but GEMINI_API_KEY is missing, it falls back to claude-opus-5 (before: the Gemini model id was sent to Anthropic and failed) — cost if wrong: none.
- plan Task 4 (visitor prompt + tool description text, admin AI label) folded into this commit alongside the secretary prompt — they share lib/ai-prompts.ts — cost if wrong: none.
- legacy update_tree/create_tree/set_tree_photo/search_trees and their helpers (findTree, treeUpdate, newTreeFields, photoTarget, legacyPromo use) removed from the secretary; staged actions now hold the resolved plan, not the model's raw input — cost if wrong: pending approvals staged before the deploy can't apply (they expire in 30 min anyway).
- tgSendPhoto sends the local file (the site may be LAN-only, Telegram can't fetch it); captions >1024 chars go as a follow-up text with the buttons; on any failure the approval falls back to text — cost if wrong: none.
- #6 (saved prompt overrides naming retired tools) — checked the live settings read-only: every prompt is the default, nothing to migrate — cost if wrong: an override pasted later from an old copy would name removed tools (they'd be refused by the loop guard).

### Deferred (minor)
- previews say "באתר יוצג" even with prices off / hidden item; ★ preview promises the deals band for sold/hidden items; replacing a promo doesn't mention the old one
- a promo planned with ends_on=today and approved after midnight reports success but is dropped
- photo approval fallback text still says "בתמונה הזו" when sendPhoto failed
- duplicated code — promoLines vs promoPreview, stream-callbacks type ×3, Planned vs PlanResult
- candidate lists unbounded (cap ~10); owner search returns 12 (plan said 8); tag matching case-sensitive
- loose input handling in create_item (options:[null] throws; unique:"false" → true)
- Telegram-created products get item/item-2 slugs and the URL isn't in the preview
- no loop-level test driving runToolLoop with a forged tool_use (the guard is unit-tested)

## Phase 6 — Cleanup and docs

### Decisions
- data/trees.ts (dev seed shape) now typed LegacyTree; ensureCategoryForName moved into lib/db/import.ts (its only user); lib/catalog.test.ts deleted (it only covered the removed isOnSale/countHe) — cost if wrong: none.

### Deferred (minor)
- stale comments in lib/db/tree-adapter.ts (bot/old-admin wording, a dangling doc comment) and its test title
- itemFromTree's `existing` parameter and its test are now unreachable (migration passes undefined)
- data/trees.ts header comment out of date; its getTree() helper unused
- blank line at the top of interface Repo; ensureCategoryForName exported but file-local
- spec §5 still lists VeteranStoryCard / AddToListBar / RequestList (real: StoryCard, ItemPurchase, RequestListSheet, RequestListButton)
