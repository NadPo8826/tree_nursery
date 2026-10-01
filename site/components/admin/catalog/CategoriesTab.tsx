import { addCategoryAction, deleteCategoryAction, moveCategoryAction, saveCategoryAction } from "@/app/admin/catalog/actions";
import type { CatalogItem, Category } from "@/lib/types";
import { ConfirmSubmit } from "./ConfirmSubmit";

function KindSelect({ value }: { value?: string }) {
  return (
    <select name="kind" defaultValue={value ?? "tree"} className="admin-input">
      <option value="tree">עצים</option>
      <option value="product">מוצרים (השקיה, מצעים…)</option>
    </select>
  );
}

function MoveButton({ slug, dir, disabled, nameHe }: { slug: string; dir: "up" | "down"; disabled: boolean; nameHe: string }) {
  return (
    <form action={moveCategoryAction}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="dir" value={dir} />
      <button
        disabled={disabled}
        aria-label={`${dir === "up" ? "הזזה למעלה" : "הזזה למטה"} — ${nameHe}`}
        className="grid h-10 w-11 place-items-center rounded-lg text-ink-muted hover:bg-sand disabled:opacity-30 disabled:hover:bg-transparent"
      >
        <span aria-hidden>{dir === "up" ? "▲" : "▼"}</span>
      </button>
    </form>
  );
}

/** Categories: order = shelf order, name, intro (SEO), and advanced kind/slug. */
export function CategoriesTab({ categories, items }: { categories: Category[]; items: CatalogItem[] }) {
  return (
    <>
      <p className="mt-3 text-[13px] text-ink-muted">
        הסדר כאן הוא סדר המדפים בקטלוג. הפתיח מופיע בראש עמוד הקטגוריה — וגם עוזר לגוגל.
      </p>
      <form
        action={addCategoryAction}
        className="mt-3 grid grid-cols-[1fr_auto] items-end gap-2 rounded-2xl border-[1.5px] border-dashed border-line-warm p-3 sm:grid-cols-[1fr_auto_auto]"
      >
        <label className="text-xs text-ink-soft">
          קטגוריה חדשה
          <input name="nameHe" required minLength={2} maxLength={40} className="admin-input" />
        </label>
        <label className="text-xs text-ink-soft">
          סוג
          <KindSelect />
        </label>
        <button className="col-span-2 h-11 rounded-full bg-clay-deep px-5 text-sm font-bold text-white sm:col-span-1">+ הוספה</button>
      </form>
      <ul className="mt-3 flex flex-col gap-2.5 pb-10">
        {categories.map((c, i) => {
          const n = items.filter((item) => item.categorySlug === c.slug).length;
          return (
            <li key={c.slug} className="flex gap-1.5 rounded-[16px_16px_40px_16px] border-[1.5px] border-line-sand bg-card py-2.5 pe-3 ps-1.5">
              <div className="flex flex-col">
                <MoveButton slug={c.slug} dir="up" disabled={i === 0} nameHe={c.nameHe} />
                <MoveButton slug={c.slug} dir="down" disabled={i === categories.length - 1} nameHe={c.nameHe} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <b className="text-base">{c.nameHe}</b>
                  <span className="text-xs text-ink-muted">
                    {c.kind === "product" ? "מוצרים" : "עצים"} · {n === 0 ? "ריקה — לא מוצגת" : n === 1 ? "פריט אחד" : `${n} פריטים`}
                  </span>
                </div>
                <form action={saveCategoryAction} className="mt-1.5 flex flex-col gap-2">
                  <input type="hidden" name="slug" value={c.slug} />
                  <label className="text-xs text-ink-soft">
                    שם
                    <input name="nameHe" defaultValue={c.nameHe} required minLength={2} maxLength={40} className="admin-input" />
                  </label>
                  <label className="text-xs text-ink-soft">
                    פתיח
                    <textarea name="introHe" rows={2} defaultValue={c.introHe} maxLength={600} className="admin-input" />
                  </label>
                  <details className="text-xs text-ink-soft">
                    <summary className="flex min-h-11 cursor-pointer items-center">מתקדם — סוג וכתובת</summary>
                    <label className="block">
                      סוג {n > 0 && <span className="text-ink-muted">(אפשר לשנות רק כשהקטגוריה ריקה)</span>}
                      <KindSelect value={c.kind} />
                    </label>
                    <label className="mt-2 block">
                      כתובת העמוד (slug)
                      <input name="newSlug" defaultValue={c.slug} maxLength={50} className="admin-input" />
                    </label>
                    <p className="mt-1 text-clay-deep">שינוי הכתובת שובר קישורים קיימים לעמוד הקטגוריה.</p>
                  </details>
                  <button className="h-11 self-start rounded-full bg-clay-deep px-5 text-sm font-bold text-white">שמירה</button>
                </form>
                {n === 0 ? (
                  <form action={deleteCategoryAction} className="mt-1">
                    <input type="hidden" name="slug" value={c.slug} />
                    <ConfirmSubmit label="מחיקת הקטגוריה" confirmLabel="למחוק סופית?" />
                  </form>
                ) : (
                  <p className="mt-1.5 text-xs text-ink-muted">כדי למחוק — העבירו קודם את הפריטים לקטגוריה אחרת.</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
