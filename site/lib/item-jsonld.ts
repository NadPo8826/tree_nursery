import type { PublicCatalog, PublicItem } from "@/lib/public-catalog";
import { decodeParam } from "@/lib/route-params";
import type { ItemKind } from "@/lib/types";

/**
 * Product structured data for an item page — built from the public item
 * only, so hidden items, AI notes and switched-off prices can't leak into
 * it. Offers aggregate the priced sizes; a promo end date becomes
 * priceValidUntil.
 */
export function itemJsonLd(item: PublicItem, base: string): object {
  const priced = item.options.filter((o) => o.price !== null).length;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.nameHe,
    url: `${base}${item.href}`,
    ...(item.kind === "tree" && item.speciesLatin && { alternateName: item.speciesLatin }),
    ...(item.descriptionHe && { description: item.descriptionHe }),
    ...(item.photos.length > 0 && { image: item.photos.map((p) => `${base}${p}`) }),
    ...(item.categoryName && { category: item.categoryName }),
    ...(item.unique && item.tagCode && { sku: item.tagCode }),
    ...(item.priceFrom && {
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "ILS",
        lowPrice: item.priceFrom.min,
        highPrice: item.priceFrom.max,
        offerCount: priced,
        availability:
          item.availability === "available" ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        ...(item.promo?.endsOn && { priceValidUntil: item.promo.endsOn }),
      },
    }),
  };
}

export function breadcrumbJsonLd(trail: { name: string; path: string }[], base: string): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: step.name,
      item: `${base}${step.path}`,
    })),
  };
}

/**
 * Resolves /tree/<slug> or /product/<slug>: the item, a redirect to its
 * canonical path when the kind in the URL is wrong, or null (→ 404) for
 * unknown, hidden or malformed slugs.
 */
export function findItemForRoute(
  catalog: PublicCatalog,
  rawSlug: string,
  kind: ItemKind,
): { item: PublicItem } | { redirect: string } | null {
  const slug = decodeParam(rawSlug);
  if (!slug) return null;
  const item = catalog.items.find((i) => i.slug === slug);
  if (!item) return null;
  return item.kind === kind ? { item } : { redirect: item.href };
}
