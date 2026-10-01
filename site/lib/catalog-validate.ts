import type {
  Availability,
  CatalogItem,
  Category,
  ItemKind,
  ItemOption,
  Promo,
} from "@/lib/types";
import { isUploadedPhoto } from "@/lib/uploads";

/**
 * One validation module for every catalog write path — admin forms,
 * Telegram tools and the migration — so they can never drift apart
 * (spec §8.5). Messages are Hebrew: the owner sees them.
 */

// bidi overrides/isolates can visually reorder text (e.g. a price in a
// Telegram preview); LRM/RLM (U+200E/F) are legitimate and kept
const BIDI_CONTROLS = /[‪-‮⁦-⁩]/g;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function cleanText(value: unknown, { multiline = false } = {}): string {
  const s = String(value ?? "")
    .normalize("NFC")
    .replace(BIDI_CONTROLS, "")
    .replace(CONTROL_CHARS, "");
  const shaped = multiline
    ? s.replace(/\r\n?/g, "\n").replace(/\t/g, " ")
    : s.replace(/[\r\n\t]+/g, " ");
  return shaped.trim();
}

export const ITEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CATEGORY_SLUG = /^[א-תa-z0-9]+(?:-[א-תa-z0-9]+)*$/;

/** A valid category URL segment from a display name ("עצי פרי והדר" → "עצי-פרי-והדר"). */
export function toCategorySlug(name: string): string {
  const slug = cleanText(name)
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^א-תa-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50)
    .replace(/-$/, "");
  return slug || "קטגוריה";
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function isValidDay(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const AVAILABILITY: Availability[] = ["available", "sold", "hidden"];

export function validateItem(input: CatalogItem, today: string): ValidationResult<CatalogItem> {
  const errors: string[] = [];
  const text = (v: unknown, max: number, label: string, { min = 0, multiline = false } = {}) => {
    const s = cleanText(v, { multiline });
    if (s.length < min) errors.push(min > 1 ? `${label}: לפחות ${min} תווים` : `${label}: חובה`);
    if (s.length > max) errors.push(`${label}: עד ${max} תווים`);
    return s;
  };
  const measure = (v: unknown, max: number, label: string): number | undefined => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > max) {
      errors.push(`${label}: מספר בין 0 ל־${max}`);
      return undefined;
    }
    return n || undefined; // 0 = not set
  };

  if (input.kind !== "tree" && input.kind !== "product") errors.push("סוג: עץ או מוצר");
  const kind: ItemKind = input.kind === "product" ? "product" : "tree";
  const slug = String(input.slug ?? "");
  if (!ITEM_SLUG.test(slug) || slug.length > 60) {
    errors.push("מזהה (slug): אותיות לטיניות קטנות, ספרות ומקפים, עד 60");
  }
  const categorySlug = String(input.categorySlug ?? "").normalize("NFC");
  if (!CATEGORY_SLUG.test(categorySlug) || categorySlug.length > 50) errors.push("קטגוריה: לא תקינה");
  if (!AVAILABILITY.includes(input.availability)) errors.push("זמינות: במלאי / אזל / מוסתר");

  const rawOptions = Array.isArray(input.options) ? input.options : [];
  if (rawOptions.length < 1 || rawOptions.length > 12) errors.push("גדלים: בין 1 ל־12");
  const ids = new Set<string>();
  const options: ItemOption[] = rawOptions.map((o, i) => {
    const n = i + 1;
    if (!/^[a-z0-9]{1,16}$/.test(o.id ?? "") || ids.has(o.id)) errors.push(`גודל ${n}: מזהה לא תקין`);
    ids.add(o.id);
    const price = o.price === null || o.price === undefined ? null : Number(o.price);
    if (price !== null && (!Number.isInteger(price) || price < 1 || price > 5_000_000)) {
      errors.push(`גודל ${n}: מחיר בשקלים שלמים, 1–5,000,000 (או ריק)`);
    }
    return {
      id: o.id,
      labelHe: text(o.labelHe, 40, `גודל ${n} — שם`),
      specHe: text(o.specHe, 80, `גודל ${n} — מידות`),
      price,
      sort: i,
    };
  });

  let promo: Promo | undefined;
  if (input.promo) {
    const percent = Number(input.promo.percent);
    if (!Number.isInteger(percent) || percent < 1 || percent > 70) errors.push("מבצע: אחוז שלם בין 1 ל־70");
    const endsOn = input.promo.endsOn?.trim() || undefined;
    if (endsOn !== undefined && !isValidDay(endsOn)) errors.push("מבצע: תאריך לא תקין");
    else if (endsOn !== undefined && endsOn > addDays(today, 365)) errors.push("מבצע: עד שנה קדימה");
    // a promo that already ended is removed — never left running without an end
    const ended = endsOn !== undefined && isValidDay(endsOn) && endsOn < today;
    if (!ended) promo = { percent, ...(endsOn ? { endsOn } : {}) };
  }

  const photos = Array.isArray(input.photos) ? input.photos : [];
  if (photos.length > 12) errors.push("תמונות: עד 12");
  if (photos.some((p) => !isUploadedPhoto(p))) errors.push("תמונות: רק תמונות שהועלו לאתר");

  const lines = Array.isArray(input.specLines) ? input.specLines : [];
  if (lines.length > 12) errors.push("שורות מפרט: עד 12");
  const specLines = lines.map((l, i) => ({
    k: text(l.k, 80, `מפרט ${i + 1}`),
    v: text(l.v, 80, `מפרט ${i + 1}`),
  }));

  const isTree = kind === "tree";
  const tagCode = isTree ? cleanText(input.tagCode) : "";
  if (!/^[0-9A-Za-z-]{0,12}$/.test(tagCode)) errors.push("מספר עץ: עד 12 ספרות/אותיות");

  const value: CatalogItem = {
    slug,
    kind,
    categorySlug,
    nameHe: text(input.nameHe, 80, "שם", { min: 2 }),
    descriptionHe: text(input.descriptionHe, 1500, "תיאור", { multiline: true }),
    aiNotesHe: text(input.aiNotesHe, 1500, "מידע לעוזר החכם", { multiline: true }),
    photos,
    availability: input.availability,
    starred: Boolean(input.starred),
    sort: Number.isInteger(input.sort) && input.sort >= 0 ? input.sort : 0,
    options,
    ...(promo ? { promo } : {}),
    specLines,
    speciesLatin: isTree ? text(input.speciesLatin, 80, "שם בוטני") : "",
    unique: isTree && Boolean(input.unique),
    tagCode,
    heightM: isTree ? measure(input.heightM, 60, "גובה (מ׳)") : undefined,
    trunkDiameterCm: isTree ? measure(input.trunkDiameterCm, 500, "קוטר גזע (ס״מ)") : undefined,
    ageYears: isTree ? measure(input.ageYears, 2000, "גיל") : undefined,
    rootBallWeightKg: isTree ? measure(input.rootBallWeightKg, 100_000, "משקל גוש (ק״ג)") : undefined,
    requirementsHe: isTree ? text(input.requirementsHe, 300, "דרישות") : "",
    rev: Number.isInteger(input.rev) && input.rev >= 1 ? input.rev : 1,
  };
  return errors.length ? { ok: false, errors } : { ok: true, value };
}

export function validateCategory(input: Category): ValidationResult<Category> {
  const errors: string[] = [];
  const slug = String(input.slug ?? "").normalize("NFC");
  if (!CATEGORY_SLUG.test(slug) || slug.length > 50) errors.push("כתובת הקטגוריה: אותיות, ספרות ומקפים, עד 50");
  const nameHe = cleanText(input.nameHe);
  if (nameHe.length < 2 || nameHe.length > 40) errors.push("שם הקטגוריה: 2–40 תווים");
  const introHe = cleanText(input.introHe, { multiline: true });
  if (introHe.length > 600) errors.push("פתיח: עד 600 תווים");
  if (input.kind !== "tree" && input.kind !== "product") errors.push("סוג קטגוריה: עצים או מוצרים");
  if (input.system !== undefined && input.system !== "veterans") errors.push("קטגוריית מערכת לא מוכרת");
  const value: Category = {
    slug,
    nameHe,
    kind: input.kind,
    introHe,
    sort: Number.isInteger(input.sort) && input.sort >= 0 ? input.sort : 0,
    ...(input.system ? { system: input.system } : {}),
  };
  return errors.length ? { ok: false, errors } : { ok: true, value };
}
