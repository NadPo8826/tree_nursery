import { formatIls } from "@/lib/format";
import type { PublicItem } from "@/lib/public-catalog";

/**
 * "₪3,200 ₪3,900" / "החל מ־₪4,200" / "למחיר — צרו קשר". Prices are
 * already public-filtered (null when the site hides prices).
 */
export function PriceTag({
  item,
  tone = "light",
  className = "",
}: {
  item: Pick<PublicItem, "options" | "priceFrom">;
  tone?: "light" | "dark";
  className?: string;
}) {
  const muted = tone === "dark" ? "text-ink-cream-soft" : "text-ink-muted";
  if (!item.priceFrom) {
    return <p className={`text-[13px] ${muted} ${className}`}>למחיר — צרו קשר</p>;
  }
  const priced = item.options.filter((o) => o.price !== null);
  const from = priced.length > 1 && item.priceFrom.min !== item.priceFrom.max;
  const cheapest = priced.find((o) => o.price === item.priceFrom!.min);
  return (
    <p className={`text-sm tabular-nums ${className}`}>
      <b className={tone === "dark" ? "text-gold-bright" : "text-clay-deep"}>
        {from && "החל מ־"}
        {formatIls(item.priceFrom.min)}
      </b>
      {cheapest?.was != null && (
        <s className={`ms-1.5 text-xs ${muted}`}>
          <span className="sr-only">במקום </span>
          {formatIls(cheapest.was)}
        </s>
      )}
    </p>
  );
}
