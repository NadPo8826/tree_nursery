import Link from "next/link";
import { hasPromoDeal, homeDeals } from "@/lib/home-deals";
import type { PublicItem } from "@/lib/public-catalog";
import { DealCard } from "./DealCard";
import { ShelfRow } from "./ShelfRow";
import { StoryCard } from "./StoryCard";

function AllDealsLink({ deals, className }: { deals: PublicItem[]; className: string }) {
  const promos = deals.filter((d) => d.promo !== null).length;
  // a star-only list would land on an empty sale filter — send those visitors to the catalog
  const toSale = hasPromoDeal(deals);
  return (
    <Link
      href={toSale ? "/catalog?f=sale" : "/catalog"}
      className={`min-h-[60px] items-center justify-between gap-4 rounded-[20px_20px_56px_20px] bg-sand px-[22px] text-ink transition-colors hover:bg-line-sand md:min-h-[52px] md:px-6 ${className}`}
    >
      <span className="flex flex-col">
        <b className="text-base">{toSale ? "לכל המבצעים בקטלוג" : "לקטלוג המלא"}</b>
        {toSale && (
          <span className="text-[13px] text-ink-muted md:hidden">
            {promos === 1 ? "פריט אחד במבצע עכשיו" : `${promos} פריטים במבצע עכשיו`}
          </span>
        )}
      </span>
      <span aria-hidden className="text-xl text-clay-deep">
        ←
      </span>
    </Link>
  );
}

/**
 * "מבצעים חמים" on the homepage: a starred tree's story card, then the
 * deals with their saving and end date. Absent when there are no deals.
 */
export function HomeDeals({ deals }: { deals: PublicItem[] }) {
  if (deals.length === 0) return null;
  const { story, cards } = homeDeals(deals);
  return (
    <section id="deals" aria-labelledby="home-deals-title" className="scroll-mt-24 px-4 pb-4 pt-4 md:px-12 md:pt-6">
      <div className="mx-auto max-w-6xl">
        <div className="md:flex md:items-end md:justify-between md:gap-10">
          <div>
            <p className="text-xs font-bold tracking-[0.12em] text-leaf-deep md:text-[13px]">עכשיו במשתלה</p>
            <h2 id="home-deals-title" className="mt-1 font-display text-[30px] leading-tight md:text-[44px]">
              מבצעים חמים
            </h2>
            <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-ink-soft md:text-[17px]">
              מחירים מיוחדים לזמן מוגבל — ועצים שבחרנו במיוחד, כי שווה לראות אותם מקרוב.
            </p>
          </div>
          <AllDealsLink deals={deals} className="hidden shrink-0 md:flex" />
        </div>
        <div className="mt-3 md:mt-5">
          <ShelfRow label="מבצעים חמים — גוללים הצידה">
            {story && <StoryCard item={story} />}
            {cards.map((item) => (
              <DealCard key={item.slug} item={item} />
            ))}
          </ShelfRow>
        </div>
        <AllDealsLink deals={deals} className="mt-6 flex md:hidden" />
      </div>
    </section>
  );
}
