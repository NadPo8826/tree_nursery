"use client";

import { useFormStatus } from "react-dom";
import { setStockAction, toggleStarAction } from "@/app/admin/catalog/actions";

function StarButton({ starred, nameHe }: { starred: boolean; nameHe: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-pressed={starred}
      aria-label={`בחירת המשתלה — ${nameHe}`}
      className={`grid size-11 place-items-center rounded-full text-[22px] leading-none transition-opacity hover:bg-sand disabled:opacity-50 ${
        starred ? "text-gold" : "text-ink-muted"
      }`}
    >
      <span aria-hidden>{starred ? "★" : "☆"}</span>
    </button>
  );
}

/** ★ on/off straight from the list. */
export function StarToggle({ slug, starred, nameHe }: { slug: string; starred: boolean; nameHe: string }) {
  return (
    <form action={toggleStarAction}>
      <input type="hidden" name="slug" value={slug} />
      {!starred && <input type="hidden" name="starred" value="on" />}
      <StarButton starred={starred} nameHe={nameHe} />
    </form>
  );
}

function StockButton({ available, nameHe }: { available: boolean; nameHe: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="switch"
      aria-checked={available}
      aria-label={`במלאי — ${nameHe}`}
      disabled={pending}
      className={`flex min-h-11 items-center ${pending ? "opacity-50" : ""}`}
    >
      <span
        className={`rounded-full px-2.5 py-1.5 text-[11px] font-bold ${
          available ? "bg-leaf text-white" : "border-[1.5px] border-ink-muted text-ink-soft"
        }`}
      >
        {available ? "במלאי" : "אזל"}
      </span>
    </button>
  );
}

/** במלאי ⇄ אזל straight from the list. */
export function StockToggle({ slug, available, nameHe }: { slug: string; available: boolean; nameHe: string }) {
  return (
    <form action={setStockAction}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="availability" value={available ? "sold" : "available"} />
      <StockButton available={available} nameHe={nameHe} />
    </form>
  );
}
