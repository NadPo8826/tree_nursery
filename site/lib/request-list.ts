import { ITEM_SLUG } from "@/lib/slugs";

/**
 * The visitor's "רשימת הצעת מחיר", as kept in localStorage: ids and
 * quantities only — never names, prices or contact details (spec §5).
 * Everything read back is untrusted and re-validated here.
 */
export interface ListEntry {
  slug: string;
  /** null = not chosen yet (lists migrated from rfq-v2). */
  optionId: string | null;
  qty: number;
}

export const LIST_KEY = "rfq-v3";
export const LEGACY_LIST_KEY = "rfq-v2";
export const MAX_LIST = 40;
const MAX_QTY = 999;
const OPTION_ID = /^[a-z0-9]{1,16}$/;

const clamp = (n: number) => Math.min(MAX_QTY, Math.max(1, Math.round(n)));
const same = (a: Pick<ListEntry, "slug" | "optionId">, slug: string, optionId: string | null) =>
  a.slug === slug && a.optionId === optionId;

function toEntry(raw: unknown, legacy: boolean): ListEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const { slug, qty } = rec;
  const optionId = legacy ? null : rec.optionId;
  if (typeof slug !== "string" || slug.length > 60 || !ITEM_SLUG.test(slug)) return null;
  if (optionId !== null && (typeof optionId !== "string" || !OPTION_ID.test(optionId))) return null;
  if (typeof qty !== "number" || !Number.isFinite(qty)) return null;
  return { slug, optionId, qty: clamp(qty) };
}

function readEntries(raw: string | null, legacy: boolean): ListEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ListEntry[] = [];
  for (const item of parsed) {
    const entry = toEntry(item, legacy);
    if (!entry || out.some((e) => same(e, entry.slug, entry.optionId))) continue;
    out.push(entry);
    if (out.length === MAX_LIST) break;
  }
  return out;
}

export function parseList(raw: string | null): ListEntry[] {
  return readEntries(raw, false);
}

/** rfq-v2 stored `{slug, qty}` — the size is chosen when the list is shown. */
export function migrateLegacyList(raw: string | null): ListEntry[] {
  return readEntries(raw, true);
}

export function addEntry(list: ListEntry[], entry: ListEntry, unique = false): ListEntry[] {
  if (list.some((e) => same(e, entry.slug, entry.optionId))) {
    return list.map((e) =>
      same(e, entry.slug, entry.optionId) ? { ...e, qty: unique ? 1 : clamp(e.qty + entry.qty) } : e,
    );
  }
  if (list.length >= MAX_LIST) return list;
  return [...list, { ...entry, qty: unique ? 1 : clamp(entry.qty) }];
}

export function setEntryQty(
  list: ListEntry[],
  slug: string,
  optionId: string | null,
  qty: number,
): ListEntry[] {
  return list.map((e) => (same(e, slug, optionId) ? { ...e, qty: clamp(qty) } : e));
}

export function removeEntry(list: ListEntry[], slug: string, optionId: string | null): ListEntry[] {
  return list.filter((e) => !same(e, slug, optionId));
}

/**
 * Brings a stored list in line with the current catalog: items that are
 * gone (hidden/deleted) or whose size no longer exists drop out; entries
 * without a size (from rfq-v2) take the item's first size. Returns the
 * same array when nothing changed, so callers can skip a write.
 */
export function reconcileList(
  list: ListEntry[],
  views: { slug: string; options: { id: string }[] }[],
): ListEntry[] {
  const bySlug = new Map(views.map((v) => [v.slug, v]));
  let changed = false;
  let next: ListEntry[] = [];
  for (const entry of list) {
    const view = bySlug.get(entry.slug);
    const optionId =
      entry.optionId === null
        ? (view?.options[0]?.id ?? null)
        : view?.options.some((o) => o.id === entry.optionId)
          ? entry.optionId
          : undefined;
    if (!view || optionId === undefined) {
      changed = true;
      continue;
    }
    if (optionId !== entry.optionId) changed = true;
    next = addEntry(next, { ...entry, optionId });
  }
  return changed ? next : list;
}

/** What a card's "+" does: open the list (already there), ask for a size first, or add. */
export function cardAddAction(
  item: { unique: boolean; options: unknown[] },
  listed: boolean,
): "open" | "choose" | "add" {
  if (listed) return "open";
  return !item.unique && item.options.length > 1 ? "choose" : "add";
}

/** Identifies one size+quantity choice, so an "added" confirmation never outlives a change. */
export function selectionKey(optionId: string | null, qty: number): string {
  return `${optionId ?? ""}:${qty}`;
}
