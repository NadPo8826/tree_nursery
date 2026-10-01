import type { PublicItem } from "@/lib/public-catalog";

/**
 * "₪24,000" — grouped by hand rather than toLocaleString, so server HTML
 * and client hydration always agree whatever ICU data each side has.
 */
export function formatIls(n: number): string {
  return `₪${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

/** "עד 31.10" for an inclusive YYYY-MM-DD end date; "" without one. */
export function promoEnds(endsOn: string | undefined): string {
  if (!endsOn) return "";
  const [, m, d] = endsOn.split("-").map(Number);
  return `עד ${d}.${m}`;
}

/** "-18%" or "-18% · עד 31.10" (plain text, e.g. for messages). */
export function promoBadge(promo: { percent: number; endsOn?: string }): string {
  const ends = promoEnds(promo.endsOn);
  return ends ? `-${promo.percent}% · ${ends}` : `-${promo.percent}%`;
}

/** The small line under a card's name. */
export function itemSubline(
  item: Pick<PublicItem, "unique" | "heightM" | "ageYears"> & { options: { specHe: string }[] },
): string {
  if (item.unique) {
    return [item.heightM && `${item.heightM} מ׳`, item.ageYears && `~${item.ageYears} שנה`]
      .filter(Boolean)
      .join(" · ");
  }
  if (item.options.length > 1) return `${item.options.length} גדלים`;
  return item.options[0]?.specHe ?? "";
}
