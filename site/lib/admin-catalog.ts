import { effectivePrice, isPromoActive } from "@/lib/catalog";
import { formatIls } from "@/lib/format";
import type { Availability, CatalogItem, Category, ItemKind, ItemOption } from "@/lib/types";

/**
 * Admin catalog rules — pure and client-safe (the editor uses the preview
 * and option ids in the browser; the server actions parse and filter).
 * Validation itself stays in lib/catalog-validate.
 */

export type AdminFilter = "all" | "attention" | "sale" | "star" | "sold";

export const ADMIN_FILTERS: { key: AdminFilter; labelHe: string }[] = [
  { key: "all", labelHe: "הכול" },
  { key: "attention", labelHe: "דורש תשומת לב" },
  { key: "sale", labelHe: "במבצע" },
  { key: "star", labelHe: "★ מסומנים" },
  { key: "sold", labelHe: "אזל" },
];

function jsonList(raw: string): unknown[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** The editor's single form → a raw item for validateItem (rev 0 = new item). */
export function parseItemForm(form: FormData): CatalogItem {
  const str = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : "";
  };
  // "" = not set; anything else goes to validation as a number (NaN is reported there)
  const measure = (key: string) => (str(key).trim() === "" ? undefined : Number(str(key)));
  const options: ItemOption[] = jsonList(str("options")).map((raw, i) => {
    const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const price = o.price === null || o.price === undefined || o.price === "" ? null : Number(o.price);
    return { id: String(o.id ?? ""), labelHe: String(o.labelHe ?? ""), specHe: String(o.specHe ?? ""), price, sort: i };
  });
  const specLines = jsonList(str("specLines")).map((raw) => {
    const l = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return { k: String(l.k ?? ""), v: String(l.v ?? "") };
  });
  const photos = jsonList(str("photos")).filter((p): p is string => typeof p === "string");
  const percent = str("promoPercent").trim();
  const endsOn = str("promoEndsOn").trim();
  const optional = {
    heightM: measure("heightM"),
    trunkDiameterCm: measure("trunkDiameterCm"),
    ageYears: measure("ageYears"),
    rootBallWeightKg: measure("rootBallWeightKg"),
  };
  return {
    slug: str("slug").trim(),
    kind: str("kind") as ItemKind,
    categorySlug: str("categorySlug"),
    nameHe: str("nameHe"),
    descriptionHe: str("descriptionHe"),
    aiNotesHe: str("aiNotesHe"),
    photos,
    availability: str("availability") as Availability,
    starred: str("starred") === "on",
    sort: Number(str("sort")) || 0,
    options,
    ...(percent ? { promo: { percent: Number(percent), ...(endsOn && { endsOn }) } } : {}),
    specLines,
    speciesLatin: str("speciesLatin"),
    unique: str("unique") === "on",
    tagCode: str("tagCode"),
    ...Object.fromEntries(Object.entries(optional).filter(([, v]) => v !== undefined)),
    requirementsHe: str("requirementsHe"),
    rev: Number(str("rev")) || 0,
  };
}

/** A URL slug for a new item: from the Latin name when there is one, never colliding. */
export function suggestItemSlug(nameHe: string, speciesLatin: string, taken: Set<string>): string {
  const base =
    speciesLatin
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 56)
      .replace(/-+$/, "") || "item";
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A stable id for a new size row ([a-z0-9]{8}). */
export function newOptionId(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ID_ALPHABET[b % 36]).join("");
}

function daysUntil(day: string, today: string): number {
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = day.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** Why an item needs the owner's attention ("דורש תשומת לב"); [] when it's fine. */
export function attentionReasons(item: CatalogItem, category: Category | undefined, today: string): string[] {
  if (item.availability === "hidden") return [];
  const reasons: string[] = [];
  if (item.photos.length === 0) reasons.push("חסרה תמונה");
  const unpriced = item.options.filter((o) => o.price === null).length;
  if (unpriced > 0) {
    reasons.push(item.options.length === 1 ? "אין מחיר" : unpriced === 1 ? "גודל אחד בלי מחיר" : `${unpriced} גדלים בלי מחיר`);
  }
  if (item.promo?.endsOn) {
    const days = daysUntil(item.promo.endsOn, today);
    if (days < 0) reasons.push("המבצע הסתיים — אפשר להסיר");
    else if (days === 0) reasons.push("המבצע נגמר היום");
    else if (days === 1) reasons.push("המבצע נגמר מחר");
    else if (days <= 3) reasons.push(`המבצע נגמר בעוד ${days} ימים`);
  }
  if (category && !category.introHe.trim()) reasons.push("לקטגוריה אין פתיח");
  return reasons;
}

const fold = (s: string) => s.normalize("NFC").toLowerCase();

export function filterAdminItems(
  items: CatalogItem[],
  categories: Category[],
  q: string,
  f: AdminFilter,
  today: string,
): CatalogItem[] {
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const needle = fold(q.trim());
  return items.filter((i) => {
    if (needle && ![i.nameHe, i.tagCode, i.speciesLatin].some((field) => fold(field).includes(needle))) return false;
    switch (f) {
      case "attention":
        return attentionReasons(i, bySlug.get(i.categorySlug), today).length > 0;
      case "sale":
        return isPromoActive(i, today);
      case "star":
        return i.starred;
      case "sold":
        return i.availability === "sold";
      default:
        return true;
    }
  });
}

/** What the site will show per size with this promo — the editor's live preview. */
export function promoPreview(item: Pick<CatalogItem, "options">, percent: number, today: string): string[] {
  if (!Number.isInteger(percent) || percent < 1 || percent > 70) return [];
  const single = item.options.length === 1;
  return item.options.map((o, i) => {
    const label = o.labelHe || (single ? "המחיר" : `גודל ${i + 1}`);
    if (o.price === null) return `${label}: אין מחיר`;
    const price = effectivePrice(o, { promo: { percent } }, today)!;
    return `${label}: ${formatIls(price)} במקום ${formatIls(o.price)}`;
  });
}

/** What the editor's save action reports back (empty = nothing to show). */
export interface ItemSaveState {
  errors: string[];
}

/**
 * How the editor opens an item's promo: an ended one (endsOn before today)
 * starts switched off with a note, so a save neither revives it nor trips
 * the date field's "not in the past" rule.
 */
export function editorPromoState(
  promo: { percent: number; endsOn?: string } | undefined,
  today: string,
): { on: boolean; endedOn: string | null } {
  if (!promo) return { on: false, endedOn: null };
  if (promo.endsOn && promo.endsOn < today) return { on: false, endedOn: promo.endsOn };
  return { on: true, endedOn: null };
}
