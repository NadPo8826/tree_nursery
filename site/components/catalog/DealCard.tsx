import Link from "next/link";
import { formatIls, promoEnds } from "@/lib/format";
import { dealPrice } from "@/lib/home-deals";
import type { PublicItem } from "@/lib/public-catalog";
import { ItemImage } from "./ItemImage";

/** A homepage deal: the photo, the badge, and what the visitor saves until when. */
export function DealCard({ item }: { item: PublicItem }) {
  const price = dealPrice(item);
  const ends = promoEnds(item.promo?.endsOn);
  const from = item.priceFrom !== null && item.priceFrom.min !== item.priceFrom.max;
  const badge = "absolute start-2.5 top-2.5 rounded-[10px] px-2.5 py-0.5 text-xs font-bold md:text-[13px]";
  return (
    <article className="group relative w-[200px] shrink-0 snap-start md:w-[276px]">
      <div className="relative h-[250px] overflow-hidden rounded-[20px_20px_20px_60px] bg-sand md:h-[270px] md:rounded-[20px_20px_20px_64px]">
        <ItemImage
          src={item.photos[0]}
          alt=""
          sizes="(min-width: 768px) 276px, 200px"
          kind={item.kind}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        {item.promo ? (
          <span className={`${badge} bg-clay-deep text-white`}>
            <bdi dir="ltr">-{item.promo.percent}%</bdi>
          </span>
        ) : (
          item.starred && <span className={`${badge} bg-soil text-gold-bright`}>★ בחירת המשתלה</span>
        )}
      </div>
      <h3 className="mt-2.5 text-base font-bold md:text-lg">
        <Link
          href={item.href}
          className="after:absolute after:inset-0 after:rounded-[20px_20px_20px_60px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-clay-deep"
        >
          {item.nameHe}
        </Link>
      </h3>
      {price && (
        <p className="mt-0.5 text-[15px] tabular-nums md:text-base">
          <b className="text-clay-deep">
            {from && "החל מ־"}
            {formatIls(price.price)}
          </b>
          {price.was !== null && (
            <>
              {" "}
              במקום <s className="text-ink-muted">{formatIls(price.was)}</s>
            </>
          )}
        </p>
      )}
      {(price?.save || ends) && (
        <p className="mt-0.5 text-[13px] md:text-sm">
          {price?.save ? <b className="text-leaf-deep">חוסכים {formatIls(price.save)}</b> : null}
          {price?.save && ends ? " · " : null}
          {ends && <span className="text-ink-muted">{ends}</span>}
        </p>
      )}
    </article>
  );
}
