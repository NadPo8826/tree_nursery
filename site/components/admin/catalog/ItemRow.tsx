import Image from "next/image";
import Link from "next/link";
import { isPromoActive } from "@/lib/catalog";
import { formatIls, promoEnds } from "@/lib/format";
import type { CatalogItem } from "@/lib/types";
import { StarToggle, StockToggle } from "./QuickToggles";

/** The owner's view of an item's price: raw (pre-promo) prices of the priced sizes. */
function rawPrice(item: CatalogItem): string {
  const prices = item.options.map((o) => o.price).filter((p): p is number => p !== null);
  if (prices.length === 0) return "אין מחיר";
  const min = Math.min(...prices);
  return prices.length > 1 && Math.max(...prices) !== min ? `החל מ־${formatIls(min)}` : formatIls(min);
}

/** One row of the admin items list: photo, name, facts, the first thing to fix, and quick toggles. */
export function ItemRow({
  item,
  categoryName,
  attention,
  today,
  active = false,
  compact = false,
}: {
  item: CatalogItem;
  categoryName: string;
  attention: string[];
  today: string;
  active?: boolean;
  compact?: boolean;
}) {
  const meta = [
    categoryName,
    item.kind === "product" && "מוצר",
    item.unique && `עץ יחיד${item.tagCode ? ` · עץ ${item.tagCode}` : ""}`,
    item.options.length > 1 && `${item.options.length} גדלים`,
  ]
    .filter(Boolean)
    .join(" · ");
  const promo = isPromoActive(item, today) ? item.promo! : null;
  const size = compact ? "size-11" : "size-[60px]";
  return (
    <li
      className={`flex items-center gap-2.5 rounded-[16px_16px_40px_16px] border-[1.5px] bg-card p-2 ${
        active ? "border-clay-deep" : "border-line-sand"
      }`}
    >
      <Link href={`/admin/catalog/${item.slug}`} className="flex min-w-0 flex-1 items-center gap-2.5">
        {item.photos[0] ? (
          <span className={`relative ${size} shrink-0 overflow-hidden rounded-xl bg-sand`}>
            <Image src={item.photos[0]} alt="" fill sizes="60px" className="object-cover" />
          </span>
        ) : (
          <span
            className={`grid ${size} shrink-0 place-items-center rounded-xl border-[1.5px] border-dashed border-clay-deep text-center text-[11px] leading-tight text-clay-deep`}
          >
            חסרה תמונה
          </span>
        )}
        <span className="flex min-w-0 flex-col">
          <b className="truncate text-[15px]">{item.nameHe}</b>
          {!compact && <span className="truncate text-xs text-ink-muted">{meta}</span>}
          <span className="text-[13px] tabular-nums">
            <b>{rawPrice(item)}</b>
            {promo && (
              <span className="ms-1.5 font-bold text-clay-deep">
                <bdi dir="ltr">-{promo.percent}%</bdi>
                {promo.endsOn && ` ${promoEnds(promo.endsOn)}`}
              </span>
            )}
          </span>
          {attention[0] && <span className="text-xs font-bold text-clay-deep">{attention[0]}</span>}
        </span>
      </Link>
      {!compact && (
        <div className="flex shrink-0 flex-col items-center">
          <StarToggle slug={item.slug} starred={item.starred} nameHe={item.nameHe} />
          {item.availability === "hidden" ? (
            <span className="flex min-h-11 items-center text-[11px] font-bold text-ink-muted">מוסתר</span>
          ) : (
            <StockToggle slug={item.slug} available={item.availability === "available"} nameHe={item.nameHe} />
          )}
        </div>
      )}
    </li>
  );
}
