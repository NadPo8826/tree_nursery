"use client";

import { useState } from "react";
import { cardAddAction } from "@/lib/request-list";
import { OptionSheet, type AddableItem } from "./OptionSheet";
import { useRequestList } from "./RequestListProvider";

/**
 * The round "+" on a card. One size (or a unique tree) adds straight to the
 * list; several sizes open a size sheet first. Once the item is on the list
 * it turns into "✓" and opens the list instead. Sold items get no button.
 */
export function AddButton({ item, className = "" }: { item: AddableItem; className?: string }) {
  const { entries, add, open } = useRequestList();
  const [choosing, setChoosing] = useState(false);
  if (item.availability !== "available") return null;

  const listed = entries.some((e) => e.slug === item.slug);
  const action = cardAddAction(item, listed);
  const onClick = () => {
    if (action === "open") open();
    else if (action === "choose") setChoosing(true);
    else add({ slug: item.slug, optionId: item.options[0]?.id ?? null, qty: 1 }, { nameHe: item.nameHe, unique: item.unique });
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={listed ? `${item.nameHe} ברשימה — פתיחת הרשימה` : `הוספה לרשימה — ${item.nameHe}`}
        className={`grid size-11 place-items-center rounded-full text-2xl leading-none shadow-[0_4px_12px_rgba(38,31,18,.25)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-deep ${
          listed ? "bg-clay-deep text-white" : "bg-card text-clay-deep"
        } ${className}`}
      >
        <span aria-hidden>{listed ? "✓" : "+"}</span>
      </button>
      {choosing && <OptionSheet item={item} open onClose={() => setChoosing(false)} />}
    </>
  );
}
