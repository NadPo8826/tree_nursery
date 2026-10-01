"use client";

import { newOptionId } from "@/lib/admin-catalog";

export interface SizeRow {
  id: string;
  labelHe: string;
  specHe: string;
  price: string; // as typed; "" = no price yet
}

const MAX_SIZES = 12;

/** Sizes & prices: each row a size name, its measurements and the price; add/remove/reorder. */
export function SizesEditor({ rows, onChange }: { rows: SizeRow[]; onChange: (next: SizeRow[]) => void }) {
  const update = (i: number, patch: Partial<SizeRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...rows];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
  };
  const field = "mt-0.5 h-11 w-full rounded-[10px] border-[1.5px] border-line-warm bg-card px-2.5 text-sm text-ink focus:border-clay-deep focus:outline-none";
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {rows.map((r, i) => (
        <div key={r.id} className="rounded-[14px] border-[1.5px] border-line-sand bg-cream p-2.5">
          <div className="grid grid-cols-6 gap-1.5">
            <label className="col-span-2 text-xs text-ink-soft">
              שם הגודל
              <input value={r.labelHe} onChange={(e) => update(i, { labelHe: e.target.value })} placeholder={rows.length === 1 ? "(לא חובה)" : "קטן"} maxLength={40} className={field} />
            </label>
            <label className="col-span-2 text-xs text-ink-soft">
              מידות
              <input value={r.specHe} onChange={(e) => update(i, { specHe: e.target.value })} placeholder="גובה · גוש" maxLength={80} className={field} />
            </label>
            <label className="col-span-2 text-xs text-ink-soft">
              מחיר ₪
              <input
                value={r.price}
                onChange={(e) => update(i, { price: e.target.value.replace(/[^\d]/g, "") })}
                inputMode="numeric"
                placeholder="אין עדיין"
                className={`${field} ${r.price === "" ? "border-clay-deep" : ""}`}
              />
            </label>
          </div>
          {rows.length > 1 && (
            <div className="mt-1 flex justify-end">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`הזזה למעלה — גודל ${i + 1}`} className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-sand disabled:opacity-30">
                <span aria-hidden>▲</span>
              </button>
              <button type="button" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`הזזה למטה — גודל ${i + 1}`} className="grid size-11 place-items-center rounded-full text-ink-soft hover:bg-sand disabled:opacity-30">
                <span aria-hidden>▼</span>
              </button>
              <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label={`הסרת גודל ${i + 1}`} className="grid size-11 place-items-center rounded-full text-clay-deep hover:bg-sand">
                <span aria-hidden>✕</span>
              </button>
            </div>
          )}
        </div>
      ))}
      {rows.length < MAX_SIZES && (
        <button
          type="button"
          onClick={() => onChange([...rows, { id: newOptionId(), labelHe: "", specHe: "", price: "" }])}
          className="h-11 rounded-full border-[1.5px] border-dashed border-clay-deep text-sm font-bold text-clay-deep"
        >
          + הוספת גודל
        </button>
      )}
    </div>
  );
}
