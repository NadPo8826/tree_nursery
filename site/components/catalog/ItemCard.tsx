import Link from "next/link";
import { itemSubline, promoEnds } from "@/lib/format";
import type { PublicItem } from "@/lib/public-catalog";
import { AddButton } from "./AddButton";
import { ItemImage } from "./ItemImage";
import { PriceTag } from "./PriceTag";

type Variant = "shelf" | "grid" | "deal";

const layout: Record<Variant, { root: string; box: string; sizes: string }> = {
  shelf: {
    root: "w-[148px] shrink-0 snap-start md:w-[220px]",
    box: "h-[172px] md:h-[240px]",
    sizes: "(min-width: 768px) 220px, 148px",
  },
  grid: {
    root: "",
    box: "aspect-[4/5]",
    sizes: "(min-width: 1024px) 270px, (min-width: 768px) 33vw, 50vw",
  },
  deal: {
    root: "w-[250px] shrink-0 snap-start md:w-[280px]",
    box: "h-[220px] md:h-[260px]",
    sizes: "(min-width: 768px) 280px, 250px",
  },
};

function Badges({ item, compact }: { item: PublicItem; compact: boolean }) {
  const badge = "w-fit rounded-[10px] px-2 py-0.5 text-[11px] font-bold";
  return (
    <div className="absolute start-2 top-2 flex flex-col items-start gap-1">
      {item.availability === "sold" && <span className={`${badge} bg-ink-muted text-white`}>אזל</span>}
      {item.promo && (
        <span className={`${badge} bg-clay-deep text-white`}>
          {/* LTR island keeps the minus sign on the number inside RTL text */}
          <bdi dir="ltr">-{item.promo.percent}%</bdi>
          {item.promo.endsOn && ` · ${promoEnds(item.promo.endsOn)}`}
        </span>
      )}
      {item.starred && (
        <span className={`${badge} bg-soil text-gold-bright`}>{compact ? "★" : "★ בחירת המשתלה"}</span>
      )}
      {item.unique && !item.starred && <span className={`${badge} bg-soil text-gold-bright`}>✦ דייר ותיק</span>}
    </div>
  );
}

/**
 * One card everywhere (shelf rows, result grids, the dark deals band).
 * The whole card is one link (stretched over the card); the "+" sits
 * above it as its own control.
 */
export function ItemCard({ item, variant, priority = false }: { item: PublicItem; variant: Variant; priority?: boolean }) {
  const { root, box, sizes } = layout[variant];
  const dark = variant === "deal";
  const sub = itemSubline(item);
  return (
    <article className={`group relative ${root}`}>
      <div className={`relative overflow-hidden rounded-[18px_18px_18px_48px] bg-sand ${box}`}>
        <ItemImage
          src={item.photos[0]}
          alt=""
          sizes={sizes}
          kind={item.kind}
          priority={priority}
          className="transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <Badges item={item} compact={variant === "shelf"} />
        <AddButton
          item={{ slug: item.slug, nameHe: item.nameHe, unique: item.unique, availability: item.availability, options: item.options }}
          className="absolute bottom-2 end-2 z-10"
        />
      </div>
      <h3 className={`mt-2 text-[15px] font-bold leading-snug ${dark ? "text-cream" : ""}`}>
        <Link
          href={item.href}
          className="after:absolute after:inset-0 after:rounded-[18px_18px_18px_48px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-clay-deep"
        >
          {item.nameHe}
        </Link>
      </h3>
      {sub && <p className={`mt-0.5 text-xs ${dark ? "text-ink-cream-soft" : "text-ink-muted"}`}>{sub}</p>}
      <PriceTag item={item} tone={dark ? "dark" : "light"} className="mt-0.5" />
    </article>
  );
}
