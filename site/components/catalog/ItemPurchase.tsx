"use client";

import { useEffect, useRef, useState } from "react";
import { QuantityInput } from "@/components/QuantityInput";
import { formatIls } from "@/lib/format";
import { selectionKey } from "@/lib/request-list";
import type { PublicItem } from "@/lib/public-catalog";
import { whatsappLink } from "@/lib/site";
import { OptionPicker } from "./OptionPicker";
import { useRequestList } from "./RequestListProvider";

type Purchasable = Pick<PublicItem, "slug" | "nameHe" | "unique" | "tagCode" | "availability" | "options">;

/**
 * Size → quantity → "הוספה לרשימה". On phones the add button lives in a
 * sticky bottom bar (with the running total and a WhatsApp question);
 * from md up the same controls sit inline. A sold item offers the
 * question only.
 */
export function ItemPurchase({ item, whatsapp }: { item: Purchasable; whatsapp: string }) {
  const { add, open } = useRequestList();
  const [optionId, setOptionId] = useState(item.options[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  // the confirmation belongs to the exact size+quantity added; changing either re-arms the button
  const [addedFor, setAddedFor] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const option = item.options.find((o) => o.id === optionId);
  const added = addedFor === selectionKey(option?.id ?? null, qty);
  const available = item.availability === "available";

  // the bar is fixed on phones: lift the corner widgets above it
  useEffect(() => {
    const classes = document.documentElement.classList;
    classes.add("rfq-open");
    return () => {
      classes.remove("rfq-open");
      clearTimeout(timer.current);
    };
  }, []);

  const question = whatsappLink(
    whatsapp,
    `שלום, ראיתי באתר את ${item.nameHe}${item.unique && item.tagCode ? ` (עץ ${item.tagCode})` : ""}${
      option?.labelHe ? ` — ${option.labelHe}` : ""
    } ורציתי לשאול…`,
  );
  const summary = [option?.labelHe, !item.unique && `${qty} יח׳`].filter(Boolean).join(" · ");
  const total = option?.price != null ? formatIls(option.price * (item.unique ? 1 : qty)) : null;

  const onAdd = () => {
    if (added) return open();
    add({ slug: item.slug, optionId: option?.id ?? null, qty }, { nameHe: item.nameHe, unique: item.unique });
    setAddedFor(selectionKey(option?.id ?? null, qty));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAddedFor(null), 3000);
  };

  return (
    <div className="mt-5 flex flex-col gap-4">
      {available && item.options.length > 1 && (
        <OptionPicker options={item.options} value={optionId} onChange={setOptionId} name={`size-${item.slug}`} />
      )}
      {option?.specHe && item.options.length === 1 && (
        <p className="text-sm text-ink-soft">
          <span className="text-ink-muted">מפרט: </span>
          {option.specHe}
        </p>
      )}
      {available && !item.unique && (
        <div className="flex items-center justify-between md:justify-start md:gap-6">
          <span className="text-[15px] font-bold">כמות</span>
          <QuantityInput label={`כמות — ${item.nameHe}`} value={qty} onChange={setQty} />
        </div>
      )}
      {!available && (
        <p className="rounded-[14px] bg-sand px-4 py-3 text-sm text-ink-soft">
          <b>אזל כרגע.</b> שאלו אותנו מתי יחזור — או מה דומה לו בשורות.
        </p>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2.5 border-t-[1.5px] border-line-sand bg-card px-4 pb-5 pt-3 shadow-[0_-8px_24px_rgba(38,31,18,.12)] md:static md:border-0 md:bg-transparent md:p-0 md:shadow-none">
        {available && (
          <>
            <div className="flex min-w-[92px] flex-col md:hidden">
              {summary && <span className="text-xs text-ink-muted">{summary}</span>}
              {total && <b className="text-lg text-clay-deep tabular-nums">{total}</b>}
            </div>
            <button
              type="button"
              onClick={onAdd}
              className={`h-[52px] flex-1 rounded-full px-6 text-base font-bold text-white transition-colors md:max-w-xs ${
                added ? "bg-leaf" : "bg-clay-deep hover:bg-[#8f4a27]"
              }`}
            >
              {added ? "✓ נוסף · לרשימה" : "+ הוספה לרשימה"}
            </button>
          </>
        )}
        <a
          href={question}
          aria-label="שאלה בוואטסאפ"
          className={`grid h-[52px] shrink-0 place-items-center rounded-full border-[1.5px] border-leaf text-leaf-deep hover:bg-leaf hover:text-white ${
            available ? "w-[52px]" : "flex-1 px-6 font-bold md:flex-none"
          }`}
        >
          {available ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z" />
              <path d="M9 10c0 3 2 5 5 5l1.2-1.2-1.8-1-1 .8c-.9-.4-1.6-1.1-2-2l.8-1-1-1.8L9 10Z" />
            </svg>
          ) : (
            "שאלו עליו בוואטסאפ"
          )}
        </a>
      </div>
    </div>
  );
}
