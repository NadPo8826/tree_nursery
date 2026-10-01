"use client";

import { itemsCountHe, useRequestList } from "./RequestListProvider";

/** Header button: the list icon with its count; opens the request list anywhere on the site. */
export function RequestListButton() {
  const { count, open } = useRequestList();
  return (
    <button
      type="button"
      onClick={open}
      aria-label={count > 0 ? `רשימת הצעת מחיר — ${itemsCountHe(count)}` : "רשימת הצעת מחיר — ריקה"}
      className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-gold-bright"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M9 5h10M9 12h10M9 19h10" />
        <path d="M4 5h.01M4 12h.01M4 19h.01" />
      </svg>
      {count > 0 && (
        <span
          aria-hidden
          className="absolute end-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gold-bright px-1 text-[11px] font-bold text-soil tabular-nums"
        >
          {count}
        </span>
      )}
    </button>
  );
}
