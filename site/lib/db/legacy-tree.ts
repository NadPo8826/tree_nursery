/**
 * The pre-catalog-v2 tree record, as stored in old db.json files. Only the
 * one-time db.json → SQLite migration (lib/db/import.ts) still reads it.
 */
export type TreeAvailability = "available" | "reserved" | "preorder" | "sold";
export type PriceMode = "hidden" | "from" | "visible";

/**
 * unique — a specific individual tree (exists once, sold one-by-one,
 *          e.g. an ancient olive with its own story and tag number).
 * stock  — a variety grown in quantity, sold by units/ranges.
 */
export type SaleType = "unique" | "stock";

export interface LegacyTree {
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
   * the search_catalog tool so it can answer care questions accurately.
   */
  aiNotesHe: string;
  /** Detailed specs — meaningful mainly for one-of-a-kind trees; 0/empty = not shown. */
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
