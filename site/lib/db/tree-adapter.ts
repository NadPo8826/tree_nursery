import { effectivePrice } from "@/lib/catalog";
import type { Availability, CatalogItem, Promo } from "@/lib/types";
import type { LegacyTree } from "./legacy-tree";

/** Legacy tree → catalog item, for the one-time db.json migration (lib/db/import.ts). */


export type LegacyPromo =
  | { kind: "none" }
  | { kind: "ok"; percent: number; effective: number }
  | { kind: "invalid"; reason: string };

/**
 * A legacy "promo price" as the percent model stores and shows it — one rule
 * for the bot, the old admin form and the migration, so none of them can
 * silently drop or change what the owner asked for.
 */
export function legacyPromo(price: number | null, promoPrice: number | undefined): LegacyPromo {
  if (price === null || typeof promoPrice !== "number" || !(promoPrice > 0)) return { kind: "none" };
  if (promoPrice >= price) return { kind: "invalid", reason: "מחיר המבצע חייב להיות נמוך מהמחיר הרגיל" };
  const percent = Math.round((1 - promoPrice / price) * 100);
  if (percent < 1 || percent > 70) {
    return { kind: "invalid", reason: `זו הנחה של ${percent}% — מבצע אפשרי בין 1% ל־70%` };
  }
  // no end date → active on any day
  const effective = effectivePrice({ price }, { promo: { percent } }, "") ?? price;
  return { kind: "ok", percent, effective };
}

/** Applies a legacy LegacyTree (old admin form / bot) onto the item it came from. */
export function itemFromTree(
  tree: LegacyTree,
  existing: CatalogItem | undefined,
  categorySlug: string,
  sort: number,
): Omit<CatalogItem, "rev"> {
  const price = tree.priceMode === "hidden" || !(tree.price > 0) ? null : Math.round(tree.price);
  const options =
    existing && existing.options.length > 0
      ? existing.options.map((o, i) => (i === 0 ? { ...o, price } : o))
      : [{ id: "main", labelHe: "", specHe: "", price, sort: 0 }];
  const requested = legacyPromo(price, tree.promoPrice);
  const promo: Promo | undefined =
    requested.kind === "ok"
      ? { percent: requested.percent, ...(existing?.promo?.endsOn ? { endsOn: existing.promo.endsOn } : {}) }
      : undefined;
  const unique = tree.saleType === "unique";
  const availability: Availability =
    tree.availability === "sold"
      ? unique || existing?.availability === "hidden"
        ? "hidden"
        : "sold"
      : "available";
  return {
    slug: tree.slug,
    kind: existing?.kind ?? "tree",
    categorySlug,
    nameHe: tree.nameHe,
    descriptionHe: tree.storyHe,
    aiNotesHe: tree.aiNotesHe,
    photos: tree.photos,
    availability,
    starred: tree.featured,
    sort: existing?.sort ?? sort,
    options,
    ...(promo ? { promo } : {}),
    specLines: existing?.specLines ?? [],
    speciesLatin: tree.speciesLatin,
    unique,
    tagCode: tree.code,
    heightM: tree.heightM || undefined,
    trunkDiameterCm: tree.trunkDiameterCm || undefined,
    ageYears: tree.ageYears || undefined,
    rootBallWeightKg: tree.rootBallWeightKg || undefined,
    requirementsHe: tree.requirementsHe ?? "",
  };
}
