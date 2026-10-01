"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A horizontally scrolling chip row that brings its active chip
 * (aria-current) into view on load — on a phone the 4th category chip
 * would otherwise sit off-screen right where the visitor just tapped.
 * Scrolls the row only, never the page.
 */
export function ChipScroller({
  children,
  className,
  role,
  label,
}: {
  children: ReactNode;
  className: string;
  role: "navigation" | "group";
  label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = row.current;
    const chip = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !chip) return;
    const c = box.getBoundingClientRect();
    const r = chip.getBoundingClientRect();
    if (r.left < c.left || r.right > c.right) {
      box.scrollBy({ left: r.left + r.width / 2 - (c.left + c.width / 2) });
    }
  }, []);
  return (
    <div ref={row} role={role} aria-label={label} className={className}>
      {children}
    </div>
  );
}
