import type { PublicItem } from "@/lib/public-catalog";

/**
 * The homepage "מבצעים חמים" section: the first starred tree with a story
 * to tell (an age or a height) gets the story card; every other deal
 * (already in hotDeals order) a card.
 */
export function homeDeals(deals: PublicItem[], limit = 6): { story: PublicItem | null; cards: PublicItem[] } {
  const story = deals.find((d) => d.starred && d.kind === "tree" && storyFigure(d) !== null) ?? null;
  return { story, cards: deals.filter((d) => d !== story).slice(0, limit) };
}

/** Price, original and saving of the cheapest priced size; null when prices are off or unset. */
export function dealPrice(item: PublicItem): { price: number; was: number | null; save: number | null } | null {
  if (!item.priceFrom) return null;
  const option = item.options.find((o) => o.price === item.priceFrom!.min);
  if (!option || option.price === null) return null;
  return { price: option.price, was: option.was, save: option.was !== null ? option.was - option.price : null };
}

/** The story card's big figure: age, else height, else nothing. */
export function storyFigure(item: PublicItem): { value: string; label: string } | null {
  if (item.ageYears) return { value: `~${item.ageYears}`, label: "שנה בשורות של מישהו" };
  if (item.heightM) return { value: String(item.heightM), label: "מטר של עץ בוגר" };
  return null;
}

/** Whether "all deals" can point at the sale filter (a star-only list would land on an empty one). */
export function hasPromoDeal(deals: PublicItem[]): boolean {
  return deals.some((d) => d.promo !== null);
}
