import type { CatalogItem, ItemOption, Tree } from "@/lib/types";

/** The veterans pseudo-category — gets a landing page like real categories. */
export const VETERANS_CATEGORY = "דיירים ותיקים";

/** URL segment for a category: spaces → hyphens (Hebrew is URL-safe). */
export function categorySlug(category: string): string {
  return category.trim().replaceAll(" ", "-");
}

/**
 * Resolve a URL segment back to the real category name by comparing slugs —
 * never by reversing the transform (names may themselves contain hyphens,
 * which would make the round-trip lossy and publish dead URLs).
 */
export function categoryFromSlug(
  slug: string,
  categories: string[],
): string | undefined {
  const decoded = decodeURIComponent(slug);
  return categories.find((c) => categorySlug(c) === decoded);
}

/** Distinct stock categories in display order (first appearance). */
export function stockCategories(trees: Tree[]): string[] {
  return [
    ...new Set(
      trees
        .filter((t) => t.saleType !== "unique")
        .map((t) => t.categoryHe)
        .filter(Boolean),
    ),
  ];
}

/** A tree's promo is active only when it actually undercuts the price. */
export function hasPromo(t: Tree): boolean {
  return typeof t.promoPrice === "number" && t.promoPrice > 0 && t.promoPrice < t.price;
}

/** On sale AND actually purchasable — the single source for nav/homepage/sales/AI. */
export function isOnSale(t: Tree): boolean {
  return hasPromo(t) && t.availability !== "sold";
}

/** Hebrew count phrase: 1 → `one` ("זן אחד"), otherwise "<n> <many>" ("3 זנים"). */
export function countHe(n: number, one: string, many: string): string {
  return n === 1 ? one : `${n} ${many}`;
}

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
