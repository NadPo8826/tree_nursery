import Link from "next/link";
import type { PublicItem } from "@/lib/public-catalog";
import { ItemCard } from "./ItemCard";

/**
 * Filtered/search results and category pages: a two-column grid on phones.
 * With filters on, a dashed end tile offers the unfiltered view; with no
 * matches, a friendly way out instead of a dead end.
 */
export function ResultsGrid({
  items,
  widerHref,
  widerLabel,
}: {
  items: PublicItem[];
  /** Set when filters are active: where "see everything" leads. */
  widerHref?: string;
  widerLabel?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="mt-6 rounded-[22px_22px_22px_64px] border-[1.5px] border-line-warm bg-card px-6 py-10 text-center">
        <p className="font-display text-2xl">לא מצאנו התאמה</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">
          אולי זה עדיין לא באתר — יש אצלנו בשורות יותר ממה שמופיע כאן.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
          {widerHref && (
            <Link href={widerHref} className="flex min-h-11 items-center text-sm font-bold text-clay-deep">
              {widerLabel ?? "ניקוי הסינון"}
            </Link>
          )}
          <Link href="/visit?topic=question" className="flex min-h-11 items-center text-sm font-bold text-leaf-deep">
            שאלו אותנו ונמצא יחד
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 md:gap-x-5 md:gap-y-8 lg:grid-cols-4">
      {items.map((item, i) => (
        <ItemCard key={item.slug} item={item} variant="grid" priority={i < 2} />
      ))}
      {widerHref && (
        <div className="flex aspect-[4/5] flex-col items-center justify-center gap-2 rounded-[18px_18px_18px_48px] border-[1.5px] border-dashed border-line-warm p-4 text-center">
          <p className="text-sm text-ink-soft">רוצים לראות עוד?</p>
          <Link href={widerHref} className="flex min-h-11 items-center text-sm font-bold text-clay-deep">
            {widerLabel ?? "לכל הקטלוג"} ←
          </Link>
        </div>
      )}
    </div>
  );
}
