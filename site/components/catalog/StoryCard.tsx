import Link from "next/link";
import { storyFigure } from "@/lib/home-deals";
import type { PublicItem } from "@/lib/public-catalog";
import { ItemImage } from "./ItemImage";

/** The homepage story card for a starred tree: a figure, a story, an invitation. */
export function StoryCard({ item }: { item: PublicItem }) {
  const figure = storyFigure(item);
  return (
    <article className="flex w-[290px] shrink-0 snap-start flex-col overflow-hidden rounded-[24px_24px_24px_84px] bg-soil text-ink-cream md:h-[380px] md:w-[600px] md:flex-row md:rounded-[28px_28px_28px_110px]">
      <div className="relative h-[210px] shrink-0 bg-sand md:h-full md:w-[290px]">
        <ItemImage src={item.photos[0]} alt={item.nameHe} sizes="290px" kind={item.kind} />
        <span className="absolute start-3 top-3 rounded-[10px] bg-gold-bright px-2.5 py-0.5 text-xs font-bold text-soil">
          ★ בחירת המשתלה
        </span>
      </div>
      <div className="flex flex-1 flex-col px-[18px] pb-[22px] pt-4 md:p-[30px]">
        {figure && (
          <p className="flex items-baseline gap-2">
            <bdi dir="ltr" className="font-display text-[44px] font-bold leading-none text-gold-bright md:text-[58px]">
              {figure.value}
            </bdi>
            <span className="text-sm text-ink-cream-soft md:text-[15px]">{figure.label}</span>
          </p>
        )}
        <h3 className="mt-2.5 font-display text-[22px] text-cream md:text-[28px]">
          {item.nameHe}
          {item.unique && item.tagCode && <span className="font-body text-[13px] text-ink-cream-soft md:text-sm"> · עץ {item.tagCode}</span>}
        </h3>
        {item.descriptionHe && (
          <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed md:text-[15px]">{item.descriptionHe}</p>
        )}
        <Link
          href={item.href}
          className="mt-3.5 inline-flex min-h-11 items-center self-start rounded-full border-[1.5px] border-gold-bright px-[18px] text-sm font-bold text-gold-bright transition-colors hover:bg-gold-bright hover:text-soil focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright md:mt-auto"
        >
          בואו לראות אותו בשורות
        </Link>
      </div>
    </article>
  );
}
