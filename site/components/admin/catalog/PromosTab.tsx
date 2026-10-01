import { setPromoAction } from "@/app/admin/catalog/actions";
import { isPromoActive } from "@/lib/catalog";
import { promoEnds } from "@/lib/format";
import type { CatalogItem } from "@/lib/types";

function PromoFields({ percent, endsOn }: { percent?: number; endsOn?: string }) {
  return (
    <>
      <label className="text-xs text-ink-soft">
        הנחה %
        <input name="percent" type="number" inputMode="numeric" min={1} max={70} required defaultValue={percent} className="admin-input" />
      </label>
      <label className="text-xs text-ink-soft">
        עד תאריך <span className="text-ink-muted">(לא חובה)</span>
        <input name="endsOn" type="date" defaultValue={endsOn} className="admin-input" />
      </label>
    </>
  );
}

/** Every promo in one place: change %, end date, or remove; start a new one. */
export function PromosTab({ items, today }: { items: CatalogItem[]; today: string }) {
  const withPromo = items
    .filter((i) => i.promo)
    .sort((a, b) => Number(isPromoActive(b, today)) - Number(isPromoActive(a, today)));
  const without = items.filter((i) => !i.promo && i.availability !== "hidden");
  return (
    <>
      <p className="mt-3 text-[13px] text-ink-muted">
        מבצע = אחוז הנחה על כל הגדלים של הפריט. אם בוחרים תאריך סיום — אחריו המבצע יורד מהאתר לבד.
      </p>
      {withPromo.length === 0 && <p className="mt-4 text-sm text-ink-soft">אין מבצעים כרגע.</p>}
      <ul className="mt-3 flex flex-col gap-2.5">
        {withPromo.map((item) => {
          const active = isPromoActive(item, today);
          return (
            <li key={item.slug} className="rounded-[16px_16px_40px_16px] border-[1.5px] border-line-sand bg-card p-3">
              <div className="flex items-baseline justify-between gap-2">
                <b>{item.nameHe}</b>
                <span className={`text-xs font-bold ${active ? "text-leaf-deep" : "text-clay-deep"}`}>
                  {active
                    ? item.promo!.endsOn
                      ? `פעיל · ${promoEnds(item.promo!.endsOn)}`
                      : "פעיל · ללא תאריך סיום"
                    : "הסתיים — לא מוצג באתר"}
                </span>
              </div>
              <form action={setPromoAction} className="mt-2 grid grid-cols-2 items-end gap-2">
                <input type="hidden" name="slug" value={item.slug} />
                <PromoFields percent={item.promo!.percent} endsOn={item.promo!.endsOn} />
                <button className="h-11 rounded-full bg-clay-deep text-sm font-bold text-white">עדכון</button>
                <button name="remove" value="1" formNoValidate className="h-11 rounded-full border-[1.5px] border-line-warm text-sm">
                  הסרת המבצע
                </button>
              </form>
            </li>
          );
        })}
      </ul>
      {without.length > 0 && (
        <form action={setPromoAction} className="mb-10 mt-4 grid grid-cols-2 items-end gap-2 rounded-2xl border-[1.5px] border-dashed border-line-warm p-3">
          <h2 className="col-span-2 text-base font-bold">מבצע חדש</h2>
          <label className="col-span-2 text-xs text-ink-soft">
            פריט
            <select name="slug" required className="admin-input">
              {without.map((i) => (
                <option key={i.slug} value={i.slug}>
                  {i.nameHe}
                </option>
              ))}
            </select>
          </label>
          <PromoFields />
          <button className="col-span-2 h-11 rounded-full bg-clay-deep text-sm font-bold text-white">הוספת המבצע</button>
        </form>
      )}
    </>
  );
}
