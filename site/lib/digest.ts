import { isBuyable, isPromoActive } from "@/lib/catalog";
import type { CatalogItem, Category } from "@/lib/types";

/**
 * Helpers for the owner's Telegram digests: raw paths ("/tree/kermes-oak")
 * are hard to scan on a phone, so they become the names the owner knows.
 */
export function pageLabel(path: string, items: CatalogItem[], categories: Category[]): string {
  if (path === "/") return "דף הבית";
  if (path === "/catalog") return "הקטלוג";
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const item = path.match(/^\/(?:tree|product)\/([^/]+)$/)?.[1];
  if (item) return items.find((i) => i.slug === decode(item))?.nameHe ?? path;
  const category = path.match(/^\/catalog\/([^/]+)$/)?.[1];
  if (category) return categories.find((c) => c.slug === decode(category))?.nameHe ?? decode(category).replace(/-/g, " ");
  return path;
}

/** Promos running today on items a visitor can actually request. */
export function promoCount(items: CatalogItem[], today: string): number {
  return items.filter((i) => isBuyable(i) && isPromoActive(i, today)).length;
}
