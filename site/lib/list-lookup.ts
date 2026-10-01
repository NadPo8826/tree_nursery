import type { PublicCatalog } from "@/lib/public-catalog";

/** What the request-list sheet needs to draw a row — public data only. */
export interface ListItemView {
  slug: string;
  nameHe: string;
  href: string;
  photo: string | null;
  unique: boolean;
  tagCode: string;
  available: boolean;
  options: { id: string; labelHe: string; price: number | null }[];
}

const MAX_SLUGS = 40;

/** Resolves the slugs a browser holds; unknown and hidden ones simply drop out. */
export function lookupListItems(slugs: unknown, catalog: PublicCatalog): ListItemView[] {
  if (!Array.isArray(slugs)) return [];
  const wanted = [...new Set(slugs.filter((s): s is string => typeof s === "string"))].slice(0, MAX_SLUGS);
  const bySlug = new Map(catalog.items.map((i) => [i.slug, i]));
  return wanted.flatMap((slug) => {
    const item = bySlug.get(slug);
    if (!item) return [];
    return [
      {
        slug: item.slug,
        nameHe: item.nameHe,
        href: item.href,
        photo: item.photos[0] ?? null,
        unique: item.unique,
        tagCode: item.tagCode,
        available: item.availability === "available",
        options: item.options.map((o) => ({ id: o.id, labelHe: o.labelHe, price: o.price })),
      },
    ];
  });
}
