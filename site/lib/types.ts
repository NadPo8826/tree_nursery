/** Data model — mirrors the planned Supabase schema (PLAN.md §2). */

/** Legacy tree availability — removed with the Tree type in phase 6. */
export type TreeAvailability = "available" | "reserved" | "preorder" | "sold";
export type PriceMode = "hidden" | "from" | "visible";

/**
 * unique — a specific individual tree (exists once, sold one-by-one,
 *          e.g. an ancient olive with its own story and tag number).
 * stock  — a variety grown in quantity, sold by units/ranges.
 */
export type SaleType = "unique" | "stock";

/**
 * Contact-form topics: the dropdown on the contact page. The key is the
 * stable identity (stored on the lead, drives admin-tab filtering); the
 * label is what visitors, the owner, and the Telegram alerts see.
 */
export const LEAD_TOPICS = [
  { key: "callback", labelHe: "בקשה ליצירת קשר" },
  { key: "visit", labelHe: "תיאום ביקור במשתלה" },
  { key: "quote", labelHe: "הצעת מחיר" },
  { key: "question", labelHe: "שאלה כללית" },
] as const;
export type LeadTopicKey = (typeof LEAD_TOPICS)[number]["key"];

export function leadTopicLabel(key: string | undefined): string | undefined {
  return LEAD_TOPICS.find((t) => t.key === key)?.labelHe;
}


export interface Tree {
  slug: string;
  code: string; // physical tag number in the nursery, e.g. "214"
  nameHe: string;
  speciesLatin: string;
  /** Catalog group set by the owner, e.g. "עצי זית" / "עצי הדר" / "עצי נוי". */
  categoryHe: string;
  storyHe: string;
  /**
   * Owner's notes for the AI assistant only (irrigation, shade, growth
   * rate, pruning…). Never rendered on the site — served to the AI through
   * the search_trees tool so it can answer care questions accurately.
   */
  aiNotesHe: string;
  /** Detailed specs — meaningful mainly for veterans; 0/empty = not shown. */
  heightM: number;
  trunkDiameterCm: number;
  ageYears: number;
  rootBallWeightKg?: number;
  requirementsHe?: string;
  price: number;
  /** Sale price — when set and lower than price, the tree shows on /sales with the old price struck through. */
  promoPrice?: number;
  priceMode: PriceMode;
  availability: TreeAvailability;
  saleType: SaleType;
  featured: boolean;
  /** Paths under /public or Supabase Storage URLs; empty → placeholder art. */
  photos: string[];
}

export interface Guide {
  slug: string;
  titleHe: string;
  categoryHe: string;
  minutes: number;
  excerptHe: string;
  bodyMd: string;
  published: boolean;
}

export interface Project {
  slug: string;
  titleHe: string;
  cityHe: string;
  /** Position on the site's stylized Israel map (SVG viewBox coords). */
  mapX: number;
  mapY: number;
  year: number;
  storyHe: string;
  metaHe: string;
  /** Uploaded photo shown beside the map; empty → placeholder art. */
  imageUrl?: string;
  published: boolean;
}

/* ---- Catalog v2 (spec §2) ------------------------------------------- */

export type ItemKind = "tree" | "product";
/** במלאי / אזל / מוסתר */
export type Availability = "available" | "sold" | "hidden";

export interface ItemOption {
  id: string; // stable within the item, [a-z0-9]{1,16}
  labelHe: string; // "קטן" / "50 מ׳"; "" for single-price items
  specHe: string; // free text, e.g. "2.5 מ׳ · גוש 60 ל׳"
  price: number | null; // whole ₪; null = no price yet
  sort: number;
}

export interface Promo {
  percent: number; // 1–70
  endsOn?: string; // YYYY-MM-DD, inclusive, Israel date
}

export interface CatalogItem {
  slug: string;
  kind: ItemKind;
  categorySlug: string;
  nameHe: string;
  descriptionHe: string;
  /** Reaches visitors through the chat assistant — not private. */
  aiNotesHe: string;
  photos: string[];
  availability: Availability;
  starred: boolean; // ★ בחירת המשתלה
  sort: number;
  options: ItemOption[];
  promo?: Promo;
  specLines: { k: string; v: string }[];
  // tree-only
  speciesLatin: string;
  unique: boolean; // one-of-a-kind specimen ("דייר ותיק")
  tagCode: string;
  heightM?: number;
  trunkDiameterCm?: number;
  ageYears?: number;
  rootBallWeightKg?: number;
  requirementsHe: string;
  /** Bumped on every write — optimistic concurrency (spec §8.3). */
  rev: number;
}

export interface Category {
  slug: string;
  nameHe: string;
  kind: ItemKind;
  introHe: string;
  sort: number;
  /** Built-in: members are all unique trees; not assignable to items. */
  system?: "veterans";
}

/** A requested item on a lead, as the server resolved it (spec §2, §8.1). */
export interface LeadItem {
  itemSlug: string;
  itemName: string; // server-resolved at submit time
  optionLabel?: string; // server-resolved; absent for single-price items
  qty?: number; // 1–999
  unitPrice?: number; // effective price (promo applied) at submit time
  legacyQty?: string; // old free-text quantity
  /** Migrated from the old form — the name came from the visitor's browser. */
  legacy?: true;
}

/** What a browser may send to /api/leads — ids only (spec §8.1). */
export interface LeadRequestItem {
  slug: string;
  optionId?: string;
  qty: number;
}
