"use client";

import { itemsCountHe, useRequestList } from "./RequestListProvider";

/** A clipboard with a right-to-left list — "a list I'll send", not a shopping cart (there's no checkout). */
function ClipboardIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect width="8" height="4" x="8" y="2" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M8 11h4M8 16h4" />
      <path d="M16 11h.01M16 16h.01" />
    </svg>
  );
}

/**
 * Header button for the request list ("רשימת הצעת מחיר"): the clipboard
 * icon with the item count; from lg it also says "רשימה". Opens the list
 * anywhere on the site.
 */
export function RequestListButton() {
  const { count, open } = useRequestList();
  return (
    <button
      type="button"
      onClick={open}
      aria-label={count > 0 ? `רשימת הצעת מחיר — ${itemsCountHe(count)}` : "רשימת הצעת מחיר — ריקה"}
      className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-gold-bright lg:flex lg:h-10 lg:w-auto lg:gap-1.5 lg:border lg:border-white/25 lg:pe-2.5 lg:ps-3"
    >
      <ClipboardIcon size={22} />
      <span aria-hidden className="hidden text-sm lg:inline">
        רשימה
      </span>
      {count > 0 && (
        <span
          aria-hidden
          className="absolute end-0.5 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gold-bright px-1 text-[11px] font-bold text-soil tabular-nums lg:static"
        >
          {count}
        </span>
      )}
    </button>
  );
}
