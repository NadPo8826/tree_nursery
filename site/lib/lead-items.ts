import { effectivePrice } from "@/lib/catalog";
import { cleanText } from "@/lib/catalog-validate";
import type { CatalogItem, LeadItem } from "@/lib/types";

export const MAX_LEAD_ITEMS = 40;
const MAX_QTY = 999;

/** A lead item as stored before catalog v2 (and in old db.json files). */
export interface LegacyLeadItem {
  treeSlug: string;
  treeName: string;
  qtyRange: string;
}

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

/** One line for the owner: "אלון מצוי · קטן × 2 · ₪4,200 ליח׳". */
export function formatLeadItem(item: LeadItem): string {
  let text = item.itemName;
  if (item.optionLabel) text += ` · ${item.optionLabel}`;
  if (item.qty !== undefined) text += ` × ${item.qty}`;
  else if (item.legacyQty) text += ` × ${item.legacyQty}`;
  if (item.unitPrice !== undefined) text += ` · ₪${item.unitPrice.toLocaleString("he-IL")} ליח׳`;
  return text;
}

// a path on this site: no scheme/host, no protocol-relative "//", no spaces
const SAME_ORIGIN_PATH = /^\/(?!\/)[^\s\\]{0,199}$/;

export function safeSourcePage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const path = cleanText(raw);
  return SAME_ORIGIN_PATH.test(path) ? path : "";
}

/** RFQ leads get their interest line from the server, not the browser. */
export function rfqInterest(items: LeadItem[]): string {
  return items.length === 1 ? "בקשת הצעת מחיר לפריט אחד" : `בקשת הצעת מחיר ל־${items.length} פריטים`;
}
