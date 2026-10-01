import type { CatalogItem, ItemOption } from "@/lib/types";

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

/** "מבצעים חמים": buyable items with an active promo or a ★ — starred first, then by percent. */
export function hotDeals(items: CatalogItem[], today: string, limit = 8): CatalogItem[] {
  const tier = (i: CatalogItem) => (i.starred ? 0 : 1);
  const percent = (i: CatalogItem) => (isPromoActive(i, today) ? i.promo!.percent : 0);
  return items
    .filter((i) => isBuyable(i) && (i.starred || isPromoActive(i, today)))
    .sort((a, b) => tier(a) - tier(b) || percent(b) - percent(a) || a.sort - b.sort)
    .slice(0, limit);
}
