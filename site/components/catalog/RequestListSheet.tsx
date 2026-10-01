"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LeadForm } from "@/components/LeadForm";
import { QuantityInput } from "@/components/QuantityInput";
import { formatIls } from "@/lib/format";
import type { ListItemView } from "@/lib/list-lookup";
import { reconcileList } from "@/lib/request-list";
import { whatsappLink } from "@/lib/site";
import { listStore } from "./list-store";
import { useRequestList } from "./RequestListProvider";
import { Sheet } from "./Sheet";

type Views = { key: string; items: ListItemView[] } | { key: string; failed: true };

/**
 * The list as a sheet: rows resolved through /api/catalog/lookup (public
 * data only), quantity and remove controls, and the three-field request
 * form. Items that disappeared from the catalog drop out quietly.
 */
export function RequestListSheet({ whatsapp }: { whatsapp: string }) {
  const { entries, isOpen, close, setQty, remove, clear, notify } = useRequestList();
  const slugsKey = [...new Set(entries.map((e) => e.slug))].join(",");
  const [views, setViews] = useState<Views | null>(null);

  useEffect(() => {
    if (!isOpen || !slugsKey) return;
    let live = true;
    fetch("/api/catalog/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slugs: slugsKey.split(",") }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ items: ListItemView[] }>) : Promise.reject()))
      .then(({ items }) => {
        if (!live) return;
        setViews({ key: slugsKey, items });
        listStore.update((list) => reconcileList(list, items));
      })
      .catch(() => {
        if (live) setViews({ key: slugsKey, failed: true });
      });
    return () => {
      live = false;
    };
  }, [isOpen, slugsKey]);

  // rows for the slugs we have data for (a removal changes the key but not the data)
  const items = views && "items" in views ? views.items : [];
  const failed = views !== null && "failed" in views && views.key === slugsKey;
  const rows = entries.flatMap((entry) => {
    const view = items.find((v) => v.slug === entry.slug);
    if (!view) return [];
    const option = view.options.find((o) => o.id === entry.optionId);
    return [{ entry, view, option }];
  });
  const loading = entries.length > 0 && rows.length === 0 && !failed;

  const whatsappText =
    "שלום, אשמח להצעת מחיר על הרשימה מהאתר:\n" +
    rows
      .map(({ entry, view, option }) => {
        const size = option?.labelHe ? ` (${option.labelHe})` : "";
        const amount = view.unique ? (view.tagCode ? ` (עץ ${view.tagCode})` : "") : ` × ${entry.qty}`;
        return `- ${view.nameHe}${size}${amount}`;
      })
      .join("\n");

  return (
    <Sheet open={isOpen} onClose={close} title="רשימת הצעת מחיר">
      {entries.length === 0 ? (
        <div className="py-6">
          <p className="text-[15px] leading-relaxed text-ink-soft">
            הרשימה ריקה עדיין. מוסיפים עצים ומוצרים מהקטלוג — ושולחים אלינו בקשה אחת להצעת מחיר.
          </p>
          <Link
            href="/catalog"
            onClick={close}
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-clay-deep px-6 font-semibold text-white"
          >
            לקטלוג
          </Link>
        </div>
      ) : (
        <>
          <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">
            זו לא קנייה. שולחים את הרשימה — ונחזור אליכם עם הצעה מסודרת, כולל הובלה ונטיעה.
          </p>
          {loading && <p className="mt-4 text-sm text-ink-muted">טוען את הרשימה…</p>}
          {failed && (
            <p className="mt-4 text-sm text-ink-muted">
              לא הצלחנו לטעון את פרטי הרשימה — אפשר עדיין לשלוח אותה, ונחזור אליכם.
            </p>
          )}
          <ul className="mt-3.5 flex flex-col gap-2.5">
            {rows.map(({ entry, view, option }) => (
              <li
                key={`${entry.slug}-${entry.optionId}`}
                className="grid grid-cols-[60px_1fr_auto] items-start gap-3 rounded-[16px_16px_40px_16px] border-[1.5px] border-line-sand bg-card p-2"
              >
                <div className="relative size-[60px] overflow-hidden rounded-xl bg-sand">
                  {view.photo && <Image src={view.photo} alt="" fill sizes="60px" className="object-cover" />}
                </div>
                <div className="min-w-0">
                  <Link href={view.href} onClick={close} className="text-[15px] font-bold hover:text-clay-deep">
                    {view.nameHe}
                  </Link>
                  <p className="text-[13px] text-ink-muted">
                    {[
                      view.unique ? `עץ ייחודי${view.tagCode ? ` · עץ ${view.tagCode}` : ""}` : null,
                      option?.labelHe ? `גודל: ${option.labelHe}` : null,
                      option?.price != null ? formatIls(option.price) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {!view.available && <p className="text-[13px] font-semibold text-clay-deep">אזל כרגע — נבדוק ונחזור אליכם</p>}
                  {!view.unique && (
                    <div className="mt-1.5 w-fit">
                      <QuantityInput
                        label={`כמות — ${view.nameHe}`}
                        value={entry.qty}
                        onChange={(qty) => setQty(entry.slug, entry.optionId, qty)}
                      />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => remove(entry.slug, entry.optionId)}
                  aria-label={`הסרה — ${view.nameHe}`}
                  className="grid size-11 place-items-center rounded-full text-ink-muted hover:bg-sand hover:text-ink"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M10 7V5h4v2" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-5">
            <LeadForm
              channel="rfq"
              withEmail={false}
              items={entries.map((e) => ({ slug: e.slug, ...(e.optionId && { optionId: e.optionId }), qty: e.qty }))}
              messageLabel="משהו שכדאי שנדע? (לא חובה — למשל עיר, גישה למנוף)"
              submitLabel="שליחת הבקשה"
              onSuccess={() => {
                clear();
                close();
                notify("הבקשה נשלחה ✓ — נחזור אליכם בהקדם");
              }}
            />
            {rows.length > 0 && (
              <a
                href={whatsappLink(whatsapp, whatsappText)}
                className="mx-auto mt-2 flex min-h-11 w-fit items-center text-sm font-bold text-leaf-deep"
              >
                או שלחו את הרשימה בוואטסאפ
              </a>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}
