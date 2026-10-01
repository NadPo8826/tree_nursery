"use client";

import { itemsCountHe, useRequestList } from "./RequestListProvider";

/**
 * A shopping cart — the icon every store visitor recognizes. Drawn facing
 * right-to-left (handle on the right), as direction-implying icons are in RTL.
 * The list it opens says plainly it's a quote request, not a purchase.
 */
function CartIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="16" cy="21" r="1" />
      <circle cx="5" cy="21" r="1" />
      <path d="M21.95 2.05h-2l-2.66 12.42a2 2 0 0 1-2 1.58H5.51a2 2 0 0 1-1.95-1.57L1.91 7.05h16.97" />
    </svg>
  );
}

/**
 * Header button for the request list ("רשימת הצעת מחיר"): a cart with the
 * item count, like any online store. Opens the list anywhere on the site.
 */
export function RequestListButton() {
  const { count, open } = useRequestList();
  return (
    <button
      type="button"
      onClick={open}
      aria-label={count > 0 ? `רשימת הצעת מחיר — ${itemsCountHe(count)}` : "רשימת הצעת מחיר — ריקה"}
      className="relative grid size-11 shrink-0 place-items-center rounded-full text-ink-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-gold-bright"
    >
      <CartIcon size={23} />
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
