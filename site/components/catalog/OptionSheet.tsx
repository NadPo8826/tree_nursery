"use client";

import { useState } from "react";
import { QuantityInput } from "@/components/QuantityInput";
import type { PublicItem } from "@/lib/public-catalog";
import { OptionPicker } from "./OptionPicker";
import { useRequestList } from "./RequestListProvider";
import { Sheet } from "./Sheet";

export type AddableItem = Pick<PublicItem, "slug" | "nameHe" | "unique" | "availability" | "options">;

/** Quick add for a multi-size item from a card: choose the size first, then add. */
export function OptionSheet({ item, open, onClose }: { item: AddableItem; open: boolean; onClose: () => void }) {
  const { add } = useRequestList();
  const [optionId, setOptionId] = useState(item.options[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  return (
    <Sheet open={open} onClose={onClose} title={item.nameHe}>
      <div className="mt-3 flex flex-col gap-5">
        <OptionPicker options={item.options} value={optionId} onChange={setOptionId} name={`size-${item.slug}`} />
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-bold">כמות</span>
          <QuantityInput label={`כמות — ${item.nameHe}`} value={qty} onChange={setQty} />
        </div>
        <button
          type="button"
          onClick={() => {
            add({ slug: item.slug, optionId, qty }, { nameHe: item.nameHe, unique: item.unique });
            onClose();
          }}
          className="h-[52px] rounded-full bg-clay-deep text-base font-bold text-white"
        >
          + הוספה לרשימה
        </button>
      </div>
    </Sheet>
  );
}
