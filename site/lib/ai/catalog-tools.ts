import { suggestItemSlug, newOptionId } from "@/lib/admin-catalog";
import { effectivePrice, isPromoActive } from "@/lib/catalog";
import { cleanText, validateItem } from "@/lib/catalog-validate";
import { ItemConflictError } from "@/lib/db/items";
import type { Repo } from "@/lib/db/store";
import { formatIls, promoEnds } from "@/lib/format";
import { buildPublicCatalog, type PublicItem } from "@/lib/public-catalog";
import type { Availability, CatalogItem, Category, ItemKind, ItemOption, Promo } from "@/lib/types";
import { isUploadedPhoto } from "@/lib/uploads";

/**
 * The catalog side of the AI tools (spec §7, §8.3–8.4), shared by the
 * Telegram secretary and the website chat. Plans are pure: they resolve the
 * model's references, validate, and describe EVERY field they would write;
 * the stored plan carries the resolved slug/option, the item's rev and the
 * normalized values. Applies re-read, re-validate and refuse on a rev change.
 */

export const PREVIEW_LIMIT = 3500;
const RESULT_BYTES = 6144;
const CONFLICT = "השתנה בינתיים — בקש שוב (לא שיניתי כלום)";
const TOO_LONG = "ארוך מדי לאישור בטלגרם — עדכנו בניהול האתר (/admin)";

export type Ref<T> = { ok: true; value: T } | { ok: false; error: string; candidates?: string[] };
export interface Plan<R> {
  summaryHe: string;
  resolved: R;
}
export type PlanResult<R> = Plan<R> | { error: string; candidates?: string[] };

const fold = (s: string) => cleanText(s).normalize("NFC").toLowerCase();
const label = (i: CatalogItem) => `${i.nameHe}${i.unique && i.tagCode ? ` (עץ ${i.tagCode})` : ""} [${i.slug}]`;
const AVAILABILITY_HE: Record<Availability, string> = { available: "במלאי", sold: "אזל", hidden: "מוסתר" };

/** By slug, then exact name, then a unique partial name — never a guess. */
export function resolveItemRef(items: CatalogItem[], ref: string, opts: { includeHidden?: boolean } = {}): Ref<CatalogItem> {
  const pool = opts.includeHidden ? items : items.filter((i) => i.availability !== "hidden");
  const r = fold(String(ref ?? ""));
  if (!r) return { ok: false, error: "חסר שם פריט" };
  const bySlug = pool.find((i) => i.slug === r);
  if (bySlug) return { ok: true, value: bySlug };
  for (const match of [(i: CatalogItem) => fold(i.nameHe) === r, (i: CatalogItem) => fold(i.nameHe).includes(r) || i.tagCode === r]) {
    const found = pool.filter(match);
    if (found.length === 1) return { ok: true, value: found[0] };
    if (found.length > 1) return { ok: false, error: "יש כמה פריטים שמתאימים — איזה מהם?", candidates: found.map(label) };
  }
  return { ok: false, error: "לא מצאתי פריט בשם הזה בקטלוג" };
}

/** A size by id or label; no label on a multi-size item → ask which. */
export function resolveOptionRef(item: CatalogItem, ref: string | undefined): Ref<ItemOption> {
  const r = fold(String(ref ?? ""));
  const labels = item.options.map((o) => o.labelHe || o.id);
  if (!r) {
    return item.options.length === 1
      ? { ok: true, value: item.options[0] }
      : { ok: false, error: `ל„${item.nameHe}” כמה גדלים — איזה?`, candidates: labels };
  }
  const exact = item.options.filter((o) => o.id === r || fold(o.labelHe) === r);
  const found = exact.length ? exact : item.options.filter((o) => fold(o.labelHe).includes(r));
  if (found.length === 1) return { ok: true, value: found[0] };
  return { ok: false, error: found.length ? "יש כמה גדלים שמתאימים — איזה?" : "אין גודל כזה", candidates: labels };
}

export function resolveCategoryRef(categories: Category[], ref: string): Ref<Category> {
  const r = fold(String(ref ?? ""));
  const names = categories.map((c) => c.nameHe);
  const exact = categories.find((c) => c.slug === r || fold(c.nameHe) === r);
  if (exact) return { ok: true, value: exact };
  const partial = r ? categories.filter((c) => fold(c.nameHe).includes(r)) : [];
  if (partial.length === 1) return { ok: true, value: partial[0] };
  return { ok: false, error: "צריך קטגוריה קיימת — אחת מאלה (או להוסיף בניהול האתר):", candidates: names };
}

/** Drops items from the end until the JSON fits the byte budget. */
function capped(build: (n: number) => object, count: number): string {
  for (let n = count; n >= 0; n--) {
    const json = JSON.stringify(build(n));
    if (Buffer.byteLength(json) <= RESULT_BYTES || n === 0) return json;
  }
  return "{}";
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The website chat's catalog search: public items only, public prices, care notes. */
export function searchForVisitor(
  items: CatalogItem[],
  categories: Category[],
  settings: { showPrices: boolean },
  today: string,
  query: string,
  kind: ItemKind | undefined,
  maxHeightM?: number,
): string {
  const notes = new Map(items.map((i) => [i.slug, i.aiNotesHe]));
  // any word counts ("עץ זית", "גינה קטנה"); a hit in the name, Latin name or
  // category weighs more than one in the description, care notes or sizes
  const words = fold(query ?? "").split(/\s+/).filter((w) => w.length >= 2);
  const score = (i: PublicItem): number =>
    words.reduce((sum, w) => {
      if ([i.nameHe, i.speciesLatin, i.categoryName].some((f) => fold(f).includes(w))) return sum + 3;
      const more = [i.descriptionHe, notes.get(i.slug) ?? "", ...i.options.flatMap((o) => [o.labelHe, o.specHe])];
      return more.some((f) => fold(f).includes(w)) ? sum + 1 : sum;
    }, 0);
  const visible = buildPublicCatalog(items, categories, settings, today).items;
  const found = visible
    .filter((i) => (!kind || i.kind === kind) && (!maxHeightM || !i.unique || !i.heightM || i.heightM <= maxHeightM))
    .map((i) => ({ i, s: words.length ? score(i) : 1 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.i);
  const top = found.slice(0, 8).map((i) => ({
    name: i.nameHe,
    kind: i.kind === "product" ? "מוצר" : "עץ",
    category: i.categoryName,
    ...(i.unique && { one_of_a_kind: true, tag: i.tagCode || undefined, height_m: i.heightM, age_years: i.ageYears }),
    sizes: i.options.map((o) => ({ label: o.labelHe, spec: o.specHe, price: o.price, ...(o.was !== null && { was: o.was }) })),
    ...(i.promo && { promo: { percent: i.promo.percent, ...(i.promo.endsOn && { ends: i.promo.endsOn }) } }),
    availability: i.availability === "available" ? "במלאי" : "אזל",
    description: cut(i.descriptionHe, 200),
    care_notes: cut(notes.get(i.slug) ?? "", 300),
    url: i.href,
  }));
  return capped(
    (n) => ({
      items: top.slice(0, n),
      total: found.length,
      ...(top.some((t) => t.promo) &&
        settings.showPrices && {
          prices_note: "price כבר כולל את הנחת המבצע — אל תוריד שוב; was הוא המחיר המקורי לפני ההנחה",
        }),
      ...(found.length === 0 && {
        note: "לא נמצא בקטלוג — אל תמציא; הצע חלופה מהרשימה אם מתאימה, או להשאיר פרטים ונבדוק",
        catalog_overview: visible.slice(0, 12).map((i) => ({ name: i.nameHe, category: i.categoryName })),
      }),
      ...(!settings.showPrices && { prices: "המחירים לא מוצגים באתר — הפנה לבקשת הצעת מחיר" }),
    }),
    top.length,
  );
}

/** The owner's search: every item (hidden too), raw prices, slugs for exact follow-ups. */
export function searchForOwner(items: CatalogItem[], categories: Category[], today: string, query: string, kind: ItemKind | undefined): string {
  const names = new Map(categories.map((c) => [c.slug, c.nameHe]));
  const q = fold(query ?? "");
  const found = items.filter(
    (i) => (!kind || i.kind === kind) && (!q || [i.nameHe, i.speciesLatin, i.tagCode, names.get(i.categorySlug) ?? ""].some((f) => fold(f).includes(q))),
  );
  const top = found.slice(0, 12).map((i) => ({
    slug: i.slug,
    name: i.nameHe,
    kind: i.kind === "product" ? "מוצר" : "עץ",
    category: names.get(i.categorySlug) ?? "",
    availability: AVAILABILITY_HE[i.availability],
    starred: i.starred,
    ...(i.unique && { one_of_a_kind: true, tag: i.tagCode }),
    sizes: i.options.map((o) => ({ label: o.labelHe, price: o.price })),
    ...(i.promo && { promo: { percent: i.promo.percent, ends: i.promo.endsOn, active: isPromoActive(i, today) } }),
    photos: i.photos.length,
  }));
  return capped((n) => ({ items: top.slice(0, n), total: found.length }), top.length);
}

/** "מה במבצע עכשיו?" — running promos and the owner's ★ picks. */
export function listDealsForOwner(items: CatalogItem[], today: string): string {
  return JSON.stringify({
    promos: items
      .filter((i) => isPromoActive(i, today))
      .map((i) => ({ name: i.nameHe, percent: i.promo!.percent, ends: i.promo!.endsOn ?? "ללא תאריך סיום", availability: AVAILABILITY_HE[i.availability] })),
    starred: items.filter((i) => i.starred).map((i) => ({ name: i.nameHe, availability: AVAILABILITY_HE[i.availability] })),
  });
}

/** One line per size: what the site will show with this promo. */
function promoLines(item: CatalogItem, promo: Promo | undefined, today: string): string[] {
  return item.options.map((o, i) => {
    const name = o.labelHe || (item.options.length === 1 ? "מחיר" : `גודל ${i + 1}`);
    if (o.price === null) return `${name}: אין מחיר`;
    const eff = effectivePrice(o, { promo }, today)!;
    return eff === o.price ? `${name}: ${formatIls(o.price)}` : `${name}: ${formatIls(eff)} במקום ${formatIls(o.price)}`;
  });
}

const bullet = (title: string, lines: string[]) => `${title}\n${lines.map((l) => `• ${l}`).join("\n")}`;
const refError = (r: { error: string; candidates?: string[] }) => ({ error: r.error, ...(r.candidates && { candidates: r.candidates }) });
const tooLong = <R>(p: Plan<R>): PlanResult<R> => (p.summaryHe.length > PREVIEW_LIMIT ? { error: TOO_LONG } : p);

// ---- update_item ---------------------------------------------------------

export interface UpdateItemResolved {
  slug: string;
  rev: number;
  /** Every size whose price changes — several sizes go in one preview and one approval. */
  prices: { optionId: string; price: number }[];
  availability?: Availability;
}

export function planUpdateItem(items: CatalogItem[], input: Record<string, unknown>, today: string): PlanResult<UpdateItemResolved> {
  const ref = resolveItemRef(items, String(input.item ?? ""), { includeHidden: true });
  if (!ref.ok) return refError(ref);
  const item = ref.value;
  const resolved: UpdateItemResolved = { slug: item.slug, rev: item.rev, prices: [] };
  const lines: string[] = [];
  // one size (option + price) or several (prices: [{option, price}])
  const requested: { option?: unknown; price?: unknown }[] = Array.isArray(input.prices)
    ? (input.prices as unknown[]).filter((x): x is { option?: unknown; price?: unknown } => !!x && typeof x === "object")
    : input.price !== undefined && input.price !== null
      ? [{ option: input.option, price: input.price }]
      : [];
  for (const r of requested) {
    const opt = resolveOptionRef(item, r.option === undefined || r.option === null ? undefined : String(r.option));
    if (!opt.ok) return refError(opt);
    const price = Number(r.price);
    if (!Number.isInteger(price) || price < 1 || price > 5_000_000) return { error: "מחיר בשקלים שלמים, 1–5,000,000" };
    if (resolved.prices.some((x) => x.optionId === opt.value.id)) return { error: `הגודל „${opt.value.labelHe}” מופיע פעמיים` };
    const name = opt.value.labelHe || "מחיר";
    lines.push(`${name}: ${opt.value.price === null ? "אין מחיר" : formatIls(opt.value.price)} → ${formatIls(price)}`);
    if (isPromoActive(item, today)) {
      lines.push(`  באתר, עם המבצע (${item.promo!.percent}%): ${formatIls(effectivePrice({ price }, item, today)!)}`);
    }
    resolved.prices.push({ optionId: opt.value.id, price });
  }
  if (input.availability !== undefined) {
    const a = String(input.availability) as Availability;
    if (!(a in AVAILABILITY_HE)) return { error: "זמינות: available / sold / hidden" };
    if (a !== item.availability) {
      lines.push(`זמינות: ${AVAILABILITY_HE[item.availability]} → ${AVAILABILITY_HE[a]}`);
      resolved.availability = a;
    }
  }
  if (lines.length === 0) return { error: "לא צוין שום שינוי" };
  return tooLong({ summaryHe: bullet(`עדכון „${item.nameHe}”:`, lines), resolved });
}

// ---- set_promo -----------------------------------------------------------

export interface SetPromoResolved {
  slug: string;
  rev: number;
  promo: Promo | null;
}

export function planSetPromo(items: CatalogItem[], input: Record<string, unknown>, today: string): PlanResult<SetPromoResolved> {
  const ref = resolveItemRef(items, String(input.item ?? ""), { includeHidden: true });
  if (!ref.ok) return refError(ref);
  const item = ref.value;
  const percent = Number(input.percent);
  if (percent === 0) {
    if (!item.promo) return { error: `ל„${item.nameHe}” אין מבצע` };
    return tooLong({
      summaryHe: bullet(`הסרת המבצע מ„${item.nameHe}” — באתר יוצג:`, promoLines(item, undefined, today)),
      resolved: { slug: item.slug, rev: item.rev, promo: null },
    });
  }
  const endsOn = String(input.ends_on ?? "").trim();
  const checked = validateItem({ ...item, promo: { percent, ...(endsOn && { endsOn }) } }, today);
  if (!checked.ok) return { error: checked.errors.filter((e) => e.startsWith("מבצע")).join(" · ") || checked.errors.join(" · ") };
  const promo = checked.value.promo;
  if (!promo) return { error: "התאריך כבר עבר" };
  const head = `מבצע ${promo.percent}% על „${item.nameHe}”${promo.endsOn ? ` ${promoEnds(promo.endsOn)}` : " (ללא תאריך סיום)"} — באתר יוצג:`;
  return tooLong({ summaryHe: bullet(head, promoLines(item, promo, today)), resolved: { slug: item.slug, rev: item.rev, promo } });
}

// ---- set_star ------------------------------------------------------------

export interface SetStarResolved {
  slug: string;
  rev: number;
  starred: boolean;
}

export function planSetStar(items: CatalogItem[], input: Record<string, unknown>): PlanResult<SetStarResolved> {
  const ref = resolveItemRef(items, String(input.item ?? ""), { includeHidden: true });
  if (!ref.ok) return refError(ref);
  const item = ref.value;
  const on = input.on !== false && input.on !== "false";
  if (item.starred === on) return { error: on ? "כבר מסומן ★" : "כבר לא מסומן" };
  return {
    summaryHe: on
      ? `★ בחירת המשתלה: „${item.nameHe}” יופיע במבצעים החמים בדף הבית ובראש הקטלוג`
      : `הסרת ★ מ„${item.nameHe}”`,
    resolved: { slug: item.slug, rev: item.rev, starred: on },
  };
}

// ---- set_item_photo --------------------------------------------------------

export interface SetPhotoResolved {
  slug: string;
  rev: number;
  photoUrl: string;
  replace: boolean;
}

export function planSetItemPhoto(items: CatalogItem[], input: Record<string, unknown>): PlanResult<SetPhotoResolved> {
  const ref = resolveItemRef(items, String(input.item ?? ""), { includeHidden: true });
  if (!ref.ok) return refError(ref);
  const item = ref.value;
  const photoUrl = String(input.photo_url ?? "").trim();
  if (!isUploadedPhoto(photoUrl)) return { error: "אין תמונה שמורה — שלח קודם תמונה בצ'אט" };
  const replace = input.replace !== false;
  if (!replace && item.photos.length >= 12) return { error: "כבר יש 12 תמונות — מחקו אחת בניהול האתר" };
  return {
    summaryHe: replace ? `החלפת התמונה הראשית של „${item.nameHe}” בתמונה הזו` : `הוספת התמונה הזו לגלריה של „${item.nameHe}”`,
    resolved: { slug: item.slug, rev: item.rev, photoUrl, replace },
  };
}

// ---- create_item ---------------------------------------------------------

export interface CreateItemResolved {
  item: Omit<CatalogItem, "rev">;
}

export function planCreateItem(
  items: CatalogItem[],
  categories: Category[],
  input: Record<string, unknown>,
  today: string,
): PlanResult<CreateItemResolved> {
  const kind: ItemKind = input.kind === "product" ? "product" : "tree";
  const cat = resolveCategoryRef(categories.filter((c) => c.kind === kind), String(input.category ?? ""));
  if (!cat.ok) return refError({ ...cat, candidates: categories.filter((c) => c.kind === kind).map((c) => c.nameHe) });
  const rawOptions = Array.isArray(input.options) && input.options.length
    ? (input.options as Record<string, unknown>[])
    : [{ label: "", spec: "", price: input.price }];
  const options: ItemOption[] = rawOptions.map((o, i) => ({
    id: rawOptions.length === 1 ? "main" : newOptionId(),
    labelHe: String(o.label ?? ""),
    specHe: String(o.spec ?? ""),
    price: o.price === undefined || o.price === null || o.price === "" ? null : Number(o.price),
    sort: i,
  }));
  const unique = kind === "tree" && Boolean(input.unique);
  const photo = String(input.photo_url ?? "").trim();
  const name = String(input.name ?? "");
  const draft: CatalogItem = {
    slug: suggestItemSlug(name, String(input.species_latin ?? ""), new Set(items.map((i) => i.slug))),
    kind,
    categorySlug: cat.value.slug,
    nameHe: name,
    descriptionHe: String(input.description ?? ""),
    aiNotesHe: String(input.ai_notes ?? ""),
    photos: isUploadedPhoto(photo) ? [photo] : [],
    availability: "available",
    starred: false,
    sort: 0,
    options,
    specLines: [],
    speciesLatin: String(input.species_latin ?? ""),
    unique,
    tagCode: unique ? String(input.tag ?? "") : "",
    ...(unique && {
      heightM: input.height_m as number | undefined,
      trunkDiameterCm: input.trunk_cm as number | undefined,
      ageYears: input.age_years as number | undefined,
    }),
    requirementsHe: "",
    rev: 1,
  };
  const checked = validateItem(draft, today);
  if (!checked.ok) return { error: checked.errors.join(" · ") };
  const v = checked.value;
  const lines = [
    `שם: ${v.nameHe}`,
    `סוג: ${kind === "product" ? "מוצר" : v.unique ? "עץ יחיד (כמות 1)" : "עץ"}`,
    `קטגוריה: ${cat.value.nameHe}`,
    ...v.options.map((o, i) => {
      const sizeName = o.labelHe || (v.options.length === 1 ? "מחיר" : `גודל ${i + 1}`);
      return `${sizeName}: ${o.price === null ? "אין מחיר" : formatIls(o.price)}${o.specHe ? ` · ${o.specHe}` : ""}`;
    }),
    ...(v.speciesLatin ? [`שם בוטני: ${v.speciesLatin}`] : []),
    ...(v.unique && v.tagCode ? [`מספר עץ: ${v.tagCode}`] : []),
    ...(v.heightM ? [`גובה: ${v.heightM} מ׳`] : []),
    ...(v.trunkDiameterCm ? [`קוטר גזע: ${v.trunkDiameterCm} ס״מ`] : []),
    ...(v.ageYears ? [`גיל: ${v.ageYears} שנים`] : []),
    ...(v.descriptionHe ? [`תיאור: ${v.descriptionHe}`] : []),
    ...(v.aiNotesHe ? [`מידע לעוזר החכם (גלוי ללקוחות דרך הצ'אט): ${v.aiNotesHe}`] : []),
    `תמונה: ${v.photos.length ? "כן" : "אין"}`,
    "זמינות: במלאי",
  ];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { rev: _rev, ...item } = v;
  return tooLong({ summaryHe: bullet("פריט חדש לקטלוג:", lines), resolved: { item } });
}

// ---- apply ---------------------------------------------------------------

export type CatalogGatedTool = "update_item" | "set_promo" | "set_star" | "set_item_photo" | "create_item";
export type CatalogWriteRepo = Pick<Repo, "getItem" | "getItems" | "getCategories" | "updateItem" | "insertItem">;

/**
 * Runs an approved plan: the item must still be at the planned rev, the
 * result must pass validation, and the write itself is rev-checked.
 * `changed` tells the caller to publish.
 */
export async function applyCatalogPlan(
  tool: CatalogGatedTool,
  resolved: unknown,
  repo: CatalogWriteRepo,
  today: string,
): Promise<{ text: string; changed: boolean }> {
  if (tool === "create_item") {
    const { item } = resolved as CreateItemResolved;
    if (await repo.getItem(item.slug)) return { text: "הכתובת כבר תפוסה — בקש שוב ואכין מחדש", changed: false };
    if (!(await repo.getCategories()).some((c) => c.slug === item.categorySlug)) {
      return { text: "הקטגוריה כבר לא קיימת — לא נוסף", changed: false };
    }
    const checked = validateItem({ ...item, rev: 1 }, today);
    if (!checked.ok) return { text: `❌ ${checked.errors.join(" · ")} — לא נוסף`, changed: false };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rev: _rev, ...fresh } = checked.value;
    const saved = await repo.insertItem(fresh);
    return { text: `✅ „${saved.nameHe}” נוסף לקטלוג. תמונות נוספות ופרטים — בניהול האתר.`, changed: true };
  }

  const r = resolved as { slug: string; rev: number };
  const item = await repo.getItem(r.slug);
  if (!item) return { text: "הפריט כבר לא קיים — לא שיניתי כלום.", changed: false };
  if (item.rev !== r.rev) return { text: CONFLICT, changed: false };

  let next: CatalogItem;
  let done: string;
  switch (tool) {
    case "update_item": {
      const u = resolved as UpdateItemResolved;
      next = {
        ...item,
        options: item.options.map((o) => {
          const change = u.prices.find((x) => x.optionId === o.id);
          return change ? { ...o, price: change.price } : o;
        }),
        ...(u.availability && { availability: u.availability }),
      };
      done = `✅ עודכן „${item.nameHe}”`;
      break;
    }
    case "set_promo": {
      const p = resolved as SetPromoResolved;
      next = { ...item, promo: p.promo ?? undefined };
      done = p.promo ? `✅ מבצע ${p.promo.percent}% על „${item.nameHe}”${p.promo.endsOn ? ` ${promoEnds(p.promo.endsOn)}` : ""}` : `✅ המבצע הוסר מ„${item.nameHe}”`;
      break;
    }
    case "set_star": {
      const s = resolved as SetStarResolved;
      next = { ...item, starred: s.starred };
      done = s.starred ? `✅ „${item.nameHe}” סומן ★` : `✅ הוסר ★ מ„${item.nameHe}”`;
      break;
    }
    case "set_item_photo": {
      const ph = resolved as SetPhotoResolved;
      next = { ...item, photos: ph.replace ? [ph.photoUrl, ...item.photos.slice(1)] : [...item.photos, ph.photoUrl] };
      done = `✅ ${ph.replace ? "התמונה הראשית הוחלפה" : "התמונה נוספה לגלריה"} — „${item.nameHe}”`;
      break;
    }
  }
  const checked = validateItem(next, today);
  if (!checked.ok) return { text: `❌ ${checked.errors.join(" · ")} — לא שיניתי כלום.`, changed: false };
  try {
    await repo.updateItem({ ...checked.value, rev: item.rev });
  } catch (e) {
    if (e instanceof ItemConflictError) return { text: CONFLICT, changed: false };
    throw e;
  }
  return { text: done, changed: true };
}
