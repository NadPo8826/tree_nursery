"use client";

import { useRef, type ReactNode } from "react";

/**
 * A horizontally scrolling, snapping row of cards: swipe on phones, wheel /
 * keyboard (the row is focusable) / ‹ › buttons from md up. Bleeds to the
 * screen edges on phones so the next card peeks in.
 */
export function ShelfRow({ label, children, dark = false }: { label: string; children: ReactNode; dark?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  // RTL: the row starts on the right; negative scroll moves toward its end
  const scroll = (toEnd: boolean) =>
    row.current?.scrollBy({ left: (toEnd ? -1 : 1) * row.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow = `absolute top-[35%] z-10 hidden size-11 place-items-center rounded-full border-[1.5px] shadow-lg md:grid ${
    dark ? "border-white/20 bg-soil-deep text-ink-cream" : "border-line-warm bg-card text-ink"
  }`;
  return (
    <div className="relative">
      <div
        ref={row}
        tabIndex={0}
        role="region"
        aria-label={label}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 pt-2.5 focus-visible:outline-2 focus-visible:outline-clay-deep md:mx-0 md:scroll-px-0 md:gap-5 md:px-0"
      >
        {children}
      </div>
      <button type="button" aria-label="הקודמים" onClick={() => scroll(false)} className={`${arrow} -start-5`}>
        <span aria-hidden>›</span>
      </button>
      <button type="button" aria-label="הבאים" onClick={() => scroll(true)} className={`${arrow} -end-5`}>
        <span aria-hidden>‹</span>
      </button>
    </div>
  );
}
