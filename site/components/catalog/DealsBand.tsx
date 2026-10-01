import Link from "next/link";
import type { PublicItem } from "@/lib/public-catalog";
import { ItemCard } from "./ItemCard";
import { ShelfRow } from "./ShelfRow";

/** "מבצעים חמים" — the dark band at the top of the catalog. Nothing when there are no deals. */
export function DealsBand({ deals }: { deals: PublicItem[] }) {
  if (deals.length === 0) return null;
  return (
    <section
      aria-labelledby="deals-title"
      className="grainy -mx-4 mt-5 rounded-bl-[84px] bg-soil px-4 pb-7 pt-1.5 text-ink-cream md:mx-0 md:rounded-[28px_28px_96px_28px] md:px-8 md:pb-9"
    >
      <div className="flex items-baseline justify-between gap-3 pt-3.5">
        <h2 id="deals-title" className="font-display text-2xl text-gold-bright md:text-3xl">
          מבצעים חמים
        </h2>
        <Link href="/catalog?f=sale" className="flex min-h-11 items-center text-sm font-bold text-ink-cream hover:text-gold-bright">
          כל המבצעים ←
        </Link>
      </div>
      <ShelfRow label="מבצעים חמים — גוללים הצידה" dark>
        {deals.map((item, i) => (
          <ItemCard key={item.slug} item={item} variant="deal" priority={i < 2} />
        ))}
      </ShelfRow>
    </section>
  );
}
