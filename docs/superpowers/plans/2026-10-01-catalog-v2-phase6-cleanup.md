# Catalog v2 — Phase 6: Cleanup & docs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No code outside the one-time `db.json` migration knows the old `Tree` model; the docs describe the catalog as it now is.

**Architecture:** The last runtime user of `Tree` (the weekly Telegram digest in the reminders cron) moves to `CatalogItem`. Then the `Repo` tree methods, `treeFromItem`, the legacy `lib/catalog.ts` helpers and the `Tree` types leave `lib/types.ts`. The migration keeps a private `LegacyTree` shape in `lib/db/legacy-tree.ts`, used only by `import.ts`, `defaults.ts` and `tree-adapter.ts`.

**Tech Stack:** TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-01-catalog-v2-design.md` §10.6.

## Global Constraints

- The `db.json` → SQLite migration (`npm run db:migrate`, its tests and the restore path for old `db-*.json` backups) keeps working unchanged.
- No behavior change on any page. The weekly digest reports the same facts from the new model: active promos, and the most-viewed item pages including `/product/`.

## Review Focus

1. The weekly digest with a `/product/` page among the top pages: it shows the product's name, not the raw path.
2. Old `db-*.json` backups still migrate: the migration tests stay green.

---

### Task 1: Weekly digest on the catalog

**Files:** Modify `site/app/api/cron/reminders/route.ts`; Create `site/lib/digest.ts` and `site/lib/digest.test.ts` (pure helpers `promoCount(items, today)` and `pageLabel(path, items, categories)`).

- [ ] Tests:
  - `pageLabel("/tree/kermes-oak")` → its name.
  - `pageLabel("/product/drip")` → its name.
  - A category path → the category name.
  - An unknown path → itself.
  - `promoCount` counts only active promos on buyable items.
- [ ] Red, then implement, then green. Wire the route. Commit.

### Task 2: Retire the legacy Tree model

**Files:**
- `site/lib/db/store.ts`, `sqlite-store.ts` and `index.ts`: drop `getTrees`, `getTree`, `upsertTree` and `deleteTree`.
- `site/lib/db/tree-adapter.ts`: drop `treeFromItem`.
- `site/lib/catalog.ts`: drop `categorySlug`, `categoryFromSlug`, `stockCategories`, `hasPromo`, `isOnSale` and `countHe` when unused.
- `site/lib/types.ts`: drop `Tree`, `TreeAvailability`, `PriceMode` and `SaleType`.
- Create `site/lib/db/legacy-tree.ts` (`LegacyTree` and friends) for the migration.
- Tests:
  - `sqlite-store.test` moves to item fixtures.
  - `tree-adapter.test` keeps the `itemFromTree` and `legacyPromo` cases.
  - `catalog.test` drops the legacy helpers.

- [ ] `npx tsc --noEmit` clean; vitest green (migration tests included); `npm run build` clean. Commit.

### Task 3: Docs

- [ ] `site/README.md`: the catalog section covers items, categories, promos and ★, the admin catalog, Telegram commands and the data model, plus a link to the spec.
- [ ] `PLAN.md`: track B done.
- [ ] The spec's status line, and the dated decision in §11.
- [ ] `QA-CHECKLIST.md`: a short "everything still works" pass for phase 6.
- [ ] Commit.
