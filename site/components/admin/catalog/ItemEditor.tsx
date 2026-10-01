"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { deleteItemAction, saveItemAction } from "@/app/admin/catalog/actions";
import { editorPromoState, promoPreview, type ItemSaveState } from "@/lib/admin-catalog";
import { promoEnds } from "@/lib/format";
import type { Availability, CatalogItem, Category, ItemKind } from "@/lib/types";
import { ConfirmSubmit } from "./ConfirmSubmit";
import { PhotoManager } from "./PhotoManager";
import { SizesEditor, type SizeRow } from "./SizesEditor";
import { Segmented, Switch } from "./Switch";

interface EditorState {
  slug: string;
  rev: number;
  kind: ItemKind;
  nameHe: string;
  categorySlug: string;
  speciesLatin: string;
  descriptionHe: string;
  aiNotesHe: string;
  unique: boolean;
  tagCode: string;
  heightM: string;
  trunkDiameterCm: string;
  ageYears: string;
  rootBallWeightKg: string;
  requirementsHe: string;
  starred: boolean;
  availability: Availability;
  sort: string;
  promoOn: boolean;
  promoPercent: string;
  promoEndsOn: string;
  options: SizeRow[];
  specLines: { k: string; v: string }[];
  photos: string[];
}

const num = (n: number | undefined) => (n === undefined ? "" : String(n));

function toState(item: CatalogItem, today: string): EditorState {
  const promo = editorPromoState(item.promo, today);
  return {
    slug: item.slug,
    rev: item.rev,
    kind: item.kind,
    nameHe: item.nameHe,
    categorySlug: item.categorySlug,
    speciesLatin: item.speciesLatin,
    descriptionHe: item.descriptionHe,
    aiNotesHe: item.aiNotesHe,
    unique: item.unique,
    tagCode: item.tagCode,
    heightM: num(item.heightM),
    trunkDiameterCm: num(item.trunkDiameterCm),
    ageYears: num(item.ageYears),
    rootBallWeightKg: num(item.rootBallWeightKg),
    requirementsHe: item.requirementsHe,
    starred: item.starred,
    availability: item.availability,
    sort: String(item.sort),
    promoOn: promo.on,
    promoPercent: item.promo ? String(item.promo.percent) : "",
    // an ended promo comes back without its past date (turning it on needs a new one)
    promoEndsOn: promo.on ? (item.promo?.endsOn ?? "") : "",
    options: item.options.map((o) => ({ id: o.id, labelHe: o.labelHe, specHe: o.specHe, price: o.price === null ? "" : String(o.price) })),
    specLines: item.specLines,
    photos: item.photos,
  };
}

function Card({ title, hint, children, tone = "plain" }: { title: string; hint?: string; children: ReactNode; tone?: "plain" | "gold" }) {
  return (
    <section className={`rounded-[18px] border-[1.5px] bg-card p-4 ${tone === "gold" ? "border-gold" : "border-line-sand"}`}>
      <h2 className="text-base font-bold">{title}</h2>
      {hint && <p className="mt-0.5 text-[13px] text-ink-muted">{hint}</p>}
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-[13px] text-ink-soft">
      {label}
      {hint && <span className="text-ink-muted"> ({hint})</span>}
      {children}
    </label>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="ms-auto h-[50px] rounded-full bg-clay-deep px-8 text-base font-bold text-white disabled:opacity-60">
      {pending ? "שומר…" : "שמירה"}
    </button>
  );
}

/**
 * The item editor: one form, every section of the item, a live promo
 * preview, and a sticky save bar that shows unsaved changes. Arrays travel
 * as JSON hidden fields; the server parses and validates everything.
 */
export function ItemEditor({
  item,
  categories,
  today,
  isNew,
  justSaved,
}: {
  item: CatalogItem;
  categories: Category[];
  today: string;
  isNew: boolean;
  justSaved: boolean;
}) {
  const [initial] = useState(() => JSON.stringify(toState(item, today)));
  const [s, setS] = useState<EditorState>(() => toState(item, today));
  const endedPromo = editorPromoState(item.promo, today).endedOn;
  const alertRef = useRef<HTMLDivElement>(null);
  const [result, action] = useActionState<ItemSaveState, FormData>(saveItemAction, { errors: [] });
  const set = <K extends keyof EditorState>(key: K, value: EditorState[K]) => setS((prev) => ({ ...prev, [key]: value }));
  const dirty = JSON.stringify(s) !== initial;
  const kindCategories = categories.filter((c) => c.kind === s.kind);

  // a fresh save lands here with ?saved=1: announce it once, then drop the flag
  useEffect(() => {
    if (!justSaved) return;
    window.dispatchEvent(new CustomEvent("admin:saved", { detail: "הפריט נשמר" }));
    window.history.replaceState(null, "", window.location.pathname);
  }, [justSaved]);

  // a failed save is useless below the fold: bring the reasons into view
  useEffect(() => {
    if (result.errors.length === 0) return;
    alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    alertRef.current?.focus({ preventScroll: true });
  }, [result]);

  // leaving through an in-app link (the list, the nav) asks first while there are unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || e.defaultPrevented) return;
      if (new URL(a.href, window.location.href).origin !== window.location.origin) return;
      if (!window.confirm("יש שינויים שלא נשמרו. לצאת בלי לשמור?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const changeKind = (kind: ItemKind) =>
    setS((prev) => ({
      ...prev,
      kind,
      categorySlug: categories.find((c) => c.slug === prev.categorySlug)?.kind === kind ? prev.categorySlug : (categories.find((c) => c.kind === kind)?.slug ?? ""),
    }));
  const preview = s.promoOn
    ? promoPreview({ options: s.options.map((o, i) => ({ ...o, price: o.price === "" ? null : Number(o.price), sort: i })) }, Number(s.promoPercent), today)
    : [];
  const input = "admin-input";

  return (
    <div className="pb-32">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/admin/catalog" className="flex min-h-11 items-center text-sm text-ink-soft hover:text-ink">
          → קטלוג
        </Link>
        <h1 className="font-display text-[26px] leading-tight">{isNew ? "פריט חדש" : item.nameHe}</h1>
        {!isNew && item.availability !== "hidden" && (
          <a href={`/${item.kind === "product" ? "product" : "tree"}/${item.slug}`} target="_blank" className="ms-auto flex min-h-11 items-center text-[13px] text-clay-deep">
            צפייה באתר ↗
          </a>
        )}
      </div>

      <form action={action} id="item-form" className="mt-3 flex flex-col gap-3.5">
        <input type="hidden" name="rev" value={isNew ? 0 : s.rev} />
        <input type="hidden" name="kind" value={s.kind} />
        <input type="hidden" name="availability" value={s.availability} />
        {s.unique && <input type="hidden" name="unique" value="on" />}
        {s.starred && <input type="hidden" name="starred" value="on" />}
        <input type="hidden" name="promoPercent" value={s.promoOn ? s.promoPercent : ""} />
        <input type="hidden" name="promoEndsOn" value={s.promoOn ? s.promoEndsOn : ""} />
        <input type="hidden" name="options" value={JSON.stringify(s.options)} />
        <input type="hidden" name="specLines" value={JSON.stringify(s.specLines.filter((l) => l.k.trim() || l.v.trim()))} />
        <input type="hidden" name="photos" value={JSON.stringify(s.photos)} />
        {!isNew && <input type="hidden" name="slug" value={s.slug} />}
        {/* switching "עץ יחיד" off hides these but keeps them — a mistaken tap loses nothing */}
        {!s.unique &&
          (["tagCode", "ageYears", "heightM", "trunkDiameterCm", "rootBallWeightKg"] as const).map((k) => (
            <input key={k} type="hidden" name={k} value={s[k]} />
          ))}

        <Card title="תמונות" hint="הראשונה מופיעה בקטלוג. הכי טוב: העץ כולו, עם משהו לקנה מידה.">
          <PhotoManager photos={s.photos} onChange={(update) => setS((prev) => ({ ...prev, photos: update(prev.photos) }))} label={s.slug} />
        </Card>

        <Card title="פרטים">
          <div className="mt-3 flex flex-col gap-3">
            <Segmented
              label="סוג"
              value={s.kind}
              onChange={changeKind}
              options={[
                { value: "tree", labelHe: "עץ" },
                { value: "product", labelHe: "מוצר (השקיה, מצע…)" },
              ]}
            />
            <Field label="שם">
              <input name="nameHe" value={s.nameHe} onChange={(e) => set("nameHe", e.target.value)} required minLength={2} maxLength={80} className={input} />
            </Field>
            <Field label="קטגוריה">
              <select name="categorySlug" value={s.categorySlug} onChange={(e) => set("categorySlug", e.target.value)} className={input}>
                {kindCategories.length === 0 && <option value="">אין קטגוריה מהסוג הזה — הוסיפו בלשונית „קטגוריות”</option>}
                {kindCategories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.nameHe}
                  </option>
                ))}
              </select>
            </Field>
            {s.kind === "tree" && (
              <Field label="שם בוטני" hint="לא חובה">
                <input name="speciesLatin" value={s.speciesLatin} onChange={(e) => set("speciesLatin", e.target.value)} dir="ltr" maxLength={80} className={`${input} text-end`} />
              </Field>
            )}
            <Field label="הסיפור / תיאור קצר">
              <textarea name="descriptionHe" value={s.descriptionHe} onChange={(e) => set("descriptionHe", e.target.value)} rows={3} maxLength={1500} className={input} />
            </Field>
            {s.kind === "tree" && (
              <>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="flex flex-col">
                    <b className="text-sm">עץ יחיד (כמות 1)</b>
                    <span className="text-xs text-ink-muted">עץ מסוים אחד, עם מספר, גובה, גזע וגיל משלו</span>
                  </span>
                  <Switch label="עץ יחיד" checked={s.unique} onChange={(v) => set("unique", v)} />
                </div>
                {s.unique && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <Field label="מספר עץ">
                      <input name="tagCode" value={s.tagCode} onChange={(e) => set("tagCode", e.target.value)} maxLength={12} className={input} />
                    </Field>
                    <Field label="גיל (שנים)">
                      <input name="ageYears" value={s.ageYears} onChange={(e) => set("ageYears", e.target.value)} inputMode="decimal" className={input} />
                    </Field>
                    <Field label="גובה (מ׳)">
                      <input name="heightM" value={s.heightM} onChange={(e) => set("heightM", e.target.value)} inputMode="decimal" className={input} />
                    </Field>
                    <Field label="קוטר גזע (ס״מ)">
                      <input name="trunkDiameterCm" value={s.trunkDiameterCm} onChange={(e) => set("trunkDiameterCm", e.target.value)} inputMode="decimal" className={input} />
                    </Field>
                    <Field label="משקל גוש (ק״ג)">
                      <input name="rootBallWeightKg" value={s.rootBallWeightKg} onChange={(e) => set("rootBallWeightKg", e.target.value)} inputMode="decimal" className={input} />
                    </Field>
                  </div>
                )}
                <Field label="דרישות" hint="שמש, השקיה — לא חובה">
                  <input name="requirementsHe" value={s.requirementsHe} onChange={(e) => set("requirementsHe", e.target.value)} maxLength={300} className={input} />
                </Field>
              </>
            )}
          </div>
        </Card>

        <Card title="גדלים ומחירים" hint="הלקוח בוחר גודל. מחיר לפריט במשתלה, בלי הובלה. בלי מחיר = „צרו קשר למחיר”.">
          <SizesEditor rows={s.options} onChange={(rows) => set("options", rows)} />
        </Card>

        <Card title="מבצע" tone="gold">
          <div className="-mt-8 flex justify-end">
            <Switch label="מבצע פעיל" checked={s.promoOn} onChange={(v) => set("promoOn", v)} />
          </div>
          {!s.promoOn && endedPromo && (
            <p className="mt-1 text-[13px] text-ink-muted">
              המבצע הקודם ({item.promo!.percent}%) הסתיים ב־{promoEnds(endedPromo).replace("עד ", "")} — הוא כבר לא מוצג באתר. להפעלה מחדש: הדליקו ובחרו תאריך חדש.
            </p>
          )}
          {s.promoOn && (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2.5">
                <Field label="הנחה %">
                  <input value={s.promoPercent} onChange={(e) => set("promoPercent", e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" placeholder="10" className={input} />
                </Field>
                <Field label="עד תאריך" hint="לא חובה">
                  <input type="date" value={s.promoEndsOn} min={today} onChange={(e) => set("promoEndsOn", e.target.value)} className={input} />
                </Field>
              </div>
              <div className="mt-2.5 text-[13px] text-ink-soft" aria-live="polite">
                {preview.length > 0 ? (
                  <>
                    <p>באתר יוצג:</p>
                    <ul className="list-inside list-disc">
                      {preview.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    {s.promoEndsOn && <p className="mt-1">אחרי התאריך המבצע יורד לבד.</p>}
                  </>
                ) : (
                  <p>אחוז שלם בין 1 ל־70.</p>
                )}
              </div>
            </>
          )}
        </Card>

        <Card title="הצגה באתר">
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="flex flex-col">
              <b className="text-sm">★ בחירת המשתלה</b>
              <span className="text-xs text-ink-muted">מופיע במבצעים החמים בדף הבית ובראש הקטלוג</span>
            </span>
            <Switch label="בחירת המשתלה" checked={s.starred} onChange={(v) => set("starred", v)} />
          </div>
          <div className="mt-2">
            <Segmented
              label="זמינות"
              value={s.availability}
              onChange={(v) => set("availability", v)}
              tone={(v) => (v === "available" ? "bg-leaf text-white" : v === "sold" ? "bg-card text-ink shadow" : "bg-soil text-cream")}
              options={[
                { value: "available", labelHe: "במלאי" },
                { value: "sold", labelHe: "אזל" },
                { value: "hidden", labelHe: "מוסתר" },
              ]}
            />
          </div>
        </Card>

        <details className="rounded-[18px] border-[1.5px] border-line-sand bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-bold">
            מפרט נוסף <span className="ms-1.5 text-xs font-normal text-ink-muted">ספיקה, נפח, חומר…</span>
          </summary>
          <div className="flex flex-col gap-2 pb-4">
            {s.specLines.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5">
                <Field label="שם">
                  <input value={l.k} onChange={(e) => set("specLines", s.specLines.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} maxLength={80} className={input} />
                </Field>
                <Field label="ערך">
                  <input value={l.v} onChange={(e) => set("specLines", s.specLines.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} maxLength={80} className={input} />
                </Field>
                <button type="button" onClick={() => set("specLines", s.specLines.filter((_, j) => j !== i))} aria-label={`הסרת שורה ${i + 1}`} className="grid size-11 place-items-center rounded-full text-clay-deep hover:bg-sand">
                  <span aria-hidden>✕</span>
                </button>
              </div>
            ))}
            {s.specLines.length < 12 && (
              <button type="button" onClick={() => set("specLines", [...s.specLines, { k: "", v: "" }])} className="h-11 rounded-full border-[1.5px] border-dashed border-clay-deep text-sm font-bold text-clay-deep">
                + שורת מפרט
              </button>
            )}
          </div>
        </details>

        <details className="rounded-[18px] border-[1.5px] border-line-sand bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-bold">
            מידע לעוזר החכם <span className="ms-1.5 text-xs font-normal text-ink-muted">השקיה, צל, קצב גידול</span>
          </summary>
          <div className="pb-4">
            <p className="text-xs font-semibold text-clay-deep">גלוי ללקוחות דרך העוזר החכם — לא לכתוב כאן דברים פנימיים.</p>
            <textarea name="aiNotesHe" value={s.aiNotesHe} onChange={(e) => set("aiNotesHe", e.target.value)} rows={4} maxLength={1500} className={input} />
          </div>
        </details>

        <details className="rounded-[18px] border-[1.5px] border-line-sand bg-card px-4">
          <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-bold">מתקדם</summary>
          <div className="grid grid-cols-2 gap-2.5 pb-4">
            <Field label="כתובת (slug)" hint={isNew ? "ריק = אוטומטי" : "קבועה"}>
              {isNew ? (
                <input name="slug" value={s.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} dir="ltr" maxLength={60} placeholder="auto" className={`${input} text-end`} />
              ) : (
                <input value={s.slug} readOnly dir="ltr" className={`${input} text-end text-ink-muted`} />
              )}
            </Field>
            <Field label="סדר בקטגוריה">
              <input name="sort" value={s.sort} onChange={(e) => set("sort", e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={input} />
            </Field>
          </div>
        </details>

        {result.errors.length > 0 && (
          <div ref={alertRef} tabIndex={-1} role="alert" className="scroll-mt-24 rounded-xl bg-alert-bg px-4 py-3 text-sm text-clay-ink focus:outline-none">
            <b>לא נשמר:</b>
            <ul className="mt-1 list-inside list-disc">
              {result.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-line-sand bg-card px-4 pb-5 pt-3 shadow-[0_-8px_24px_rgba(38,31,18,.12)]">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            {result.errors.length > 0 ? (
              <button
                type="button"
                onClick={() => alertRef.current?.scrollIntoView({ block: "center", behavior: "smooth" })}
                className="min-h-11 text-start text-[13px] font-bold text-clay-ink underline underline-offset-4"
              >
                לא נשמר — {result.errors.length === 1 ? "בעיה אחת" : `${result.errors.length} בעיות`}
              </button>
            ) : (
              dirty && <span className="text-[13px] font-bold text-clay-deep">● שינויים לא שמורים</span>
            )}
            <SaveButton />
          </div>
        </div>
      </form>

      {!isNew && (
        <form action={deleteItemAction} className="mt-6">
          <input type="hidden" name="slug" value={item.slug} />
          <ConfirmSubmit label="מחיקת הפריט" confirmLabel="למחוק סופית?" />
        </form>
      )}
    </div>
  );
}
