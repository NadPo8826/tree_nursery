"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Chevrons are drawn as SVG on purpose: the text glyphs ‹ › are mirrored
 * by the browser inside RTL text and would point the wrong way.
 */
function Chevron({ points }: { points: "left" | "right" }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={points === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

/**
 * A horizontally scrolling, snapping row of cards: swipe on phones, wheel /
 * keyboard (the row is focusable) / arrow buttons from md up — shown only
 * while there is more to scroll in that direction. Bleeds to the screen
 * edges on phones so the next card peeks in.
 */
export function ShelfRow({ label, children, dark = false }: { label: string; children: ReactNode; dark?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ back: false, forward: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    // RTL: scrollLeft is 0 at the start (right edge) and goes negative toward the end
    const measure = () => {
      const travelled = Math.abs(el.scrollLeft);
      const room = el.scrollWidth - el.clientWidth;
      setMore({ back: travelled > 4, forward: room - travelled > 4 });
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  const scroll = (forward: boolean) =>
    row.current?.scrollBy({ left: (forward ? -1 : 1) * row.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow = `absolute top-[35%] z-10 hidden size-11 place-items-center rounded-full border-[1.5px] shadow-lg ${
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
      {more.back && (
        <button type="button" aria-label="הקודמים" onClick={() => scroll(false)} className={`${arrow} -start-5 md:grid`}>
          <Chevron points="right" />
        </button>
      )}
      {more.forward && (
        <button type="button" aria-label="הבאים" onClick={() => scroll(true)} className={`${arrow} -end-5 md:grid`}>
          <Chevron points="left" />
        </button>
      )}
    </div>
  );
}
