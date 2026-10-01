import { effectivePrice, hotDeals, isPromoActive, priceFrom } from "@/lib/catalog";
import { cleanText } from "@/lib/catalog-validate";
import type { CatalogItem, Category, ItemKind } from "@/lib/types";

/**
 * The only item shape that leaves the server (spec §5, §8.7): pages,
 * client components, JSON-LD, the sitemap and the request-list lookup all
 * read PublicItem. Hidden items never become one; AI notes and the
 * revision never travel; prices follow the site-wide showPrices switch.
 */
export interface PublicOption {
  id: string;
  labelHe: string;
  specHe: string;
  /** Effective price (promo applied); null when prices are off or not set. */
  price: number | null;
  /** The original price while a promo lowers it; otherwise null. */
  was: number | null;
}

export interface PublicItem {
  slug: string;
  kind: ItemKind;
  href: string;
  categorySlug: string;
  categoryName: string;
  nameHe: string;
  descriptionHe: string;
  photos: string[];
  availability: "available" | "sold";
  starred: boolean;
  unique: boolean;
  tagCode: string;
  speciesLatin: string;
  specLines: { k: string; v: string }[];
  heightM?: number;
  trunkDiameterCm?: number;
  ageYears?: number;
  rootBallWeightKg?: number;
  requirementsHe: string;
  options: PublicOption[];
  /** Active promos only. */
  promo: { percent: number; endsOn?: string } | null;
  /** null when prices are off or no option has one. */
  priceFrom: { min: number; max: number } | null;
}

export interface PublicCategory {
  slug: string;
  nameHe: string;
  kind: ItemKind;
  introHe: string;
  system?: "veterans";
  count: number;
  href: string;
}

export interface PublicCatalog {
  items: PublicItem[];
  categories: PublicCategory[];
  deals: PublicItem[];
}

export type QuickFilter = "sale" | "star" | "unique";

export const QUICK_FILTERS: { key: QuickFilter; labelHe: string }[] = [
  { key: "star", labelHe: "★ בחירת המשתלה" },
  { key: "sale", labelHe: "במבצע" },
  { key: "unique", labelHe: "עץ ייחודי" },
];

export interface CatalogQuery {
  q: string;
  filters: QuickFilter[];
}

export function itemHref(item: Pick<CatalogItem, "kind" | "slug">): string {
  return `/${item.kind === "product" ? "product" : "tree"}/${item.slug}`;
}

export function categoryHref(slug: string): string {
  return `/catalog/${encodeURIComponent(slug)}`;
}

export function toPublicItem(
  item: CatalogItem,
  ctx: { showPrices: boolean; today: string; categoryName: string },
): PublicItem | null {
  if (item.availability === "hidden") return null;
  const promoActive = isPromoActive(item, ctx.today);
  const options = [...item.options]
    .sort((a, b) => a.sort - b.sort)
    .map((o) => {
      const price = ctx.showPrices ? effectivePrice(o, item, ctx.today) : null;
      return {
        id: o.id,
        labelHe: o.labelHe,
        specHe: o.specHe,
        price,
        was: ctx.showPrices && promoActive && o.price !== null && price !== o.price ? o.price : null,
      };
    });
  // explicit copy — never spread the item, so new internal fields stay internal
  return {
    slug: item.slug,
    kind: item.kind,
    href: itemHref(item),
    categorySlug: item.categorySlug,
    categoryName: ctx.categoryName,
    nameHe: item.nameHe,
    descriptionHe: item.descriptionHe,
    photos: item.photos,
    availability: item.availability,
    starred: item.starred,
    unique: item.kind === "tree" && item.unique,
    tagCode: item.tagCode,
    speciesLatin: item.speciesLatin,
    specLines: item.specLines,
    ...(item.heightM !== undefined && { heightM: item.heightM }),
    ...(item.trunkDiameterCm !== undefined && { trunkDiameterCm: item.trunkDiameterCm }),
    ...(item.ageYears !== undefined && { ageYears: item.ageYears }),
    ...(item.rootBallWeightKg !== undefined && { rootBallWeightKg: item.rootBallWeightKg }),
    requirementsHe: item.requirementsHe,
    options,
    promo: promoActive
      ? { percent: item.promo!.percent, ...(item.promo!.endsOn && { endsOn: item.promo!.endsOn }) }
      : null,
    priceFrom: ctx.showPrices ? priceFrom(item, ctx.today) : null,
  };
}

export function buildPublicCatalog(
  items: CatalogItem[],
  categories: Category[],
  settings: { showPrices: boolean },
  today: string,
): PublicCatalog {
  const cats = [...categories].sort((a, b) => a.sort - b.sort);
  const catIndex = new Map(cats.map((c, i) => [c.slug, i]));
  const catName = new Map(cats.map((c) => [c.slug, c.nameHe]));
  const toPublic = (i: CatalogItem) =>
    toPublicItem(i, { ...settings, today, categoryName: catName.get(i.categorySlug) ?? "" });
  const ordered = [...items].sort(
    (a, b) =>
      (catIndex.get(a.categorySlug) ?? Infinity) - (catIndex.get(b.categorySlug) ?? Infinity) ||
      a.sort - b.sort ||
      a.nameHe.localeCompare(b.nameHe, "he"),
  );
  const visible = ordered.map(toPublic).filter((i): i is PublicItem => i !== null);
  const counted = cats.map((c) => ({
    slug: c.slug,
    nameHe: c.nameHe,
    kind: c.kind,
    introHe: c.introHe,
    ...(c.system && { system: c.system }),
    count: visible.filter((i) => (c.system === "veterans" ? i.unique : i.categorySlug === c.slug)).length,
    href: categoryHref(c.slug),
  }));
  return {
    items: visible,
    categories: counted.filter((c) => c.count > 0),
    deals: hotDeals(items, today)
      .map(toPublic)
      .filter((i): i is PublicItem => i !== null),
  };
}

export function parseCatalogQuery(sp: Record<string, string | string[] | undefined>): CatalogQuery {
  const all = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  const wanted = new Set(all(sp.f).flatMap((v) => v.split(",")).map((v) => v.trim()));
  const filters = QUICK_FILTERS.map((f) => f.key).filter((k) => wanted.has(k));
  const q = cleanText(all(sp.q)[0] ?? "")
    .replace(/\s+/g, " ")
    .slice(0, 60)
    .trim();
  return { q, filters };
}

export function isFiltered(query: CatalogQuery): boolean {
  return query.q !== "" || query.filters.length > 0;
}

const fold = (s: string) => s.normalize("NFC").toLowerCase();

export function filterItems(items: PublicItem[], query: CatalogQuery): PublicItem[] {
  const needle = fold(query.q);
  return items.filter(
    (i) =>
      // same rule as the deals band: a sale you can't buy isn't a sale
      (!query.filters.includes("sale") || (i.promo !== null && i.availability === "available")) &&
      (!query.filters.includes("star") || i.starred) &&
      (!query.filters.includes("unique") || i.unique) &&
      (!needle ||
        [i.nameHe, i.speciesLatin, i.categoryName].some((field) => fold(field).includes(needle))),
  );
}

/** Category page members: veterans = every unique tree; others include their unique trees too. */
export function categoryMembers(catalog: PublicCatalog, slug: string): PublicItem[] {
  const category = catalog.categories.find((c) => c.slug === slug);
  if (!category) return [];
  return catalog.items.filter((i) =>
    category.system === "veterans" ? i.unique : i.categorySlug === slug,
  );
}

/** /catalog shelves: veterans first; a unique tree is not repeated on its category shelf. */
export function catalogShelves(
  catalog: PublicCatalog,
): { category: PublicCategory; items: PublicItem[] }[] {
  const ordered = [
    ...catalog.categories.filter((c) => c.system === "veterans"),
    ...catalog.categories.filter((c) => c.system !== "veterans"),
  ];
  return ordered
    .map((category) => ({
      category,
      items:
        category.system === "veterans"
          ? catalog.items.filter((i) => i.unique)
          : catalog.items.filter((i) => i.categorySlug === category.slug && !i.unique),
    }))
    .filter((s) => s.items.length > 0);
}

/** A catalog link keeping the filters in a stable order (f, then q). */
export function catalogHref(base: string, query: CatalogQuery): string {
  const params = new URLSearchParams();
  const f = QUICK_FILTERS.map((x) => x.key).filter((k) => query.filters.includes(k));
  if (f.length) params.set("f", f.join(","));
  if (query.q) params.set("q", query.q);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
