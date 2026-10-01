import Link from "next/link";
import type { ReactNode } from "react";
import { ShelfRow } from "./ShelfRow";

/** A titled shelf: heading + count + link, the swipe row, and an end tile to the full category. */
export function Shelf({
  title,
  heading,
  count,
  intro,
  href,
  children,
}: {
  title: string;
  /** Shown instead of the title (links still say "לכל <title>"). */
  heading?: string;
  count?: number;
  intro?: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <section className="pt-7 md:pt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[22px] md:text-[26px]">
          {heading ?? title}
          {count !== undefined && <span className="font-body text-[13px] font-normal text-ink-muted"> · {count}</span>}
        </h2>
        <Link href={href} className="flex min-h-11 shrink-0 items-center text-sm font-bold text-clay-deep hover:underline">
          לכל {title} ←
        </Link>
      </div>
      {intro && <p className="max-w-2xl text-[13px] text-ink-muted md:text-sm">{intro}</p>}
      <ShelfRow label={`${title} — גוללים הצידה`}>
        {children}
        <Link
          href={href}
          className="flex h-[172px] w-[120px] shrink-0 snap-start flex-col justify-end rounded-[18px_18px_18px_48px] border-[1.5px] border-dashed border-line-warm p-3.5 hover:border-clay-deep md:h-[240px] md:w-[160px]"
        >
          <b className="text-[15px]">כל {title}</b>
          <span aria-hidden className="mt-1.5 text-xl text-clay-deep">
            ←
          </span>
        </Link>
      </ShelfRow>
    </section>
  );
}
