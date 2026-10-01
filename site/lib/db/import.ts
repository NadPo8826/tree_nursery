import { randomUUID } from "crypto";
import { israelToday } from "@/lib/catalog";
import { cleanText, hasHiddenChars, ITEM_SLUG, toCategorySlug, validateItem } from "@/lib/catalog-validate";
import { isUploadedPhoto } from "@/lib/uploads";
import { upgradeLegacyLeadItem } from "@/lib/lead-items";
import type { CatalogItem, LeadItem } from "@/lib/types";
import { createItemRepo, type ItemRepo } from "./items";
import type { Db } from "./sqlite";
import { createSyncStore } from "./sqlite-store";
import type { DbShape, Lead, Reminder } from "./store";
import { itemFromTree, legacyPromo } from "./tree-adapter";

/** Category slug for a legacy display name, created (kind tree) on first use. */
export function ensureCategoryForName(items: ItemRepo, name: string): string {
  const clean = cleanText(name) || "ללא קטגוריה";
  const categories = items.listCategories();
  const found = categories.find((c) => c.nameHe === clean);
  if (found) return found.slug;
  const base = toCategorySlug(clean);
  let slug = base;
  // the "-n" suffix must keep the slug within the 50-character limit
  for (let n = 2; items.getCategory(slug); n++) {
    const suffix = `-${n}`;
    slug = `${base.slice(0, 50 - suffix.length).replace(/-$/, "")}${suffix}`;
  }
  const sort = Math.max(0, ...categories.map((c) => c.sort)) + 1;
  items.upsertCategory({ slug, nameHe: clean, kind: "tree", introHe: "", sort });
  return slug;
}

export type ImportCounts = Record<
  "categories" | "items" | "leads" | "reminders" | "guides" | "projects" | "testimonials" | "clients",
  number
>;

/** Brings a legacy item within the validation limits, reporting each repair. */
function repairItem(item: CatalogItem, index: number, report: string[]): CatalogItem {
  const fixed: CatalogItem = { ...item };
  const label = `${item.slug || `#${index + 1}`}`;
  if (!ITEM_SLUG.test(fixed.slug) || fixed.slug.length > 60) {
    fixed.slug = `item-${index + 1}`;
    report.push(`${label}: מזהה לא תקין הוחלף ב־${fixed.slug}`);
  }
  for (const [field, max] of [
    ["nameHe", 80],
    ["descriptionHe", 1500],
    ["aiNotesHe", 1500],
    ["requirementsHe", 300],
    ["speciesLatin", 80],
  ] as const) {
    const raw = String(fixed[field] ?? "");
    const clean = cleanText(raw, { multiline: field === "descriptionHe" || field === "aiNotesHe" });
    if (hasHiddenChars(raw)) report.push(`${label}: ${field} נוקה מתווים נסתרים`);
    fixed[field] = clean.length > max ? clean.slice(0, max) : clean;
    if (clean.length > max) report.push(`${label}: ${field} קוצר ל־${max} תווים`);
  }
  if (fixed.nameHe.length < 2) {
    fixed.nameHe = "ללא שם";
    report.push(`${label}: שם חסר — הוגדר "ללא שם"`);
  }
  if (!/^[0-9A-Za-z-]{0,12}$/.test(fixed.tagCode)) {
    report.push(`${label}: מספר עץ לא תקין ("${fixed.tagCode}") — הוסר`);
    fixed.tagCode = "";
  }
  for (const [field, max, name] of [
    ["heightM", 60, "גובה"],
    ["trunkDiameterCm", 500, "קוטר גזע"],
    ["ageYears", 2000, "גיל"],
    ["rootBallWeightKg", 100_000, "משקל גוש"],
  ] as const) {
    const v = fixed[field];
    if (v !== undefined && !(Number.isFinite(v) && v >= 0 && v <= max)) {
      report.push(`${label}: ${name} (${v}) מחוץ לטווח — הוסר`);
      fixed[field] = undefined;
    }
  }
  fixed.options = fixed.options.map((o) => {
    if (o.price === null || (Number.isInteger(o.price) && o.price >= 1 && o.price <= 5_000_000)) return o;
    report.push(`${label}: מחיר (${o.price}) מחוץ לטווח — הוסר, יש להזין מחיר בניהול`);
    return { ...o, price: null };
  });
  const photos = fixed.photos.filter(isUploadedPhoto);
  if (photos.length !== fixed.photos.length) {
    report.push(`${label}: הוסרו ${fixed.photos.length - photos.length} תמונות שאינן מהאתר`);
  }
  fixed.photos = photos.slice(0, 12);
  return fixed;
}

/** Imports a whole DbShape. Runs inside the caller's transaction. */
export function importDbShape(db: Db, shape: DbShape, report: string[]): ImportCounts {
  const items = createItemRepo(db);
  const store = createSyncStore(db);
  const today = israelToday();
  const counts: ImportCounts = {
    categories: 0,
    items: 0,
    leads: 0,
    reminders: 0,
    guides: 0,
    projects: 0,
    testimonials: 0,
    clients: 0,
  };

  const reportedCategories = new Set<string>();
  shape.trees.forEach((tree, i) => {
    if (hasHiddenChars(tree.categoryHe) && !reportedCategories.has(tree.categoryHe)) {
      reportedCategories.add(tree.categoryHe);
      report.push(`קטגוריה "${cleanText(tree.categoryHe)}" נוקתה מתווים נסתרים`);
    }
    const categorySlug = ensureCategoryForName(items, tree.categoryHe);
    const draft = repairItem({ ...itemFromTree(tree, undefined, categorySlug, i), rev: 1 }, i, report);
    const price = tree.priceMode === "hidden" || !(tree.price > 0) ? null : Math.round(tree.price);
    const promo = legacyPromo(price, tree.promoPrice);
    if (promo.kind === "invalid") report.push(`${draft.slug}: מבצע הוסר — ${promo.reason}`);
    if (promo.kind === "ok" && promo.effective !== tree.promoPrice) {
      const he = (n: number) => n.toLocaleString("en-US");
      report.push(`${draft.slug}: מחיר המבצע עוגל מ־${he(tree.promoPrice!)} ל־${he(promo.effective)} (${promo.percent}%)`);
    }
    const checked = validateItem(draft, today);
    // every field is repairable above; anything left is a bug — stop, never drop
    if (!checked.ok) throw new Error(`${draft.slug}: ${checked.errors.join("; ")}`);
    items.insertItem(checked.value);
    counts.items++;
  });
  counts.categories = items.listCategories().length;

  for (const raw of shape.leads) {
    // leads are never dropped: missing ids/dates are filled, every text is cleaned
    const id = raw.id || randomUUID();
    const clean = (value: unknown, field: string, multiline = false) => {
      if (hasHiddenChars(value)) report.push(`פנייה ${id}: ${field} נוקה מתווים נסתרים`);
      return cleanText(value, { multiline });
    };
    const lead: Lead = {
      ...raw,
      id,
      createdAt: raw.createdAt || new Date(0).toISOString(),
      name: clean(raw.name, "name"),
      phone: clean(raw.phone, "phone"),
      ...(raw.email !== undefined ? { email: clean(raw.email, "email") } : {}),
      message: clean(raw.message, "message", true),
      interest: clean(raw.interest, "interest"),
      status: raw.status ?? "new",
      items: (Array.isArray(raw.items) ? raw.items : [])
        .map((item, n) =>
          upgradeLegacyLeadItem({
            treeSlug: clean(item.treeSlug, `items[${n}].treeSlug`),
            treeName: clean(item.treeName, `items[${n}].treeName`),
            qtyRange: clean(item.qtyRange, `items[${n}].qtyRange`),
          }),
        )
        .filter((item): item is LeadItem => item !== null),
      ...(raw.quotesSent
        ? { quotesSent: raw.quotesSent.map((q, n) => ({ ...q, body: clean(q.body, `quotesSent[${n}].body`, true) })) }
        : {}),
    };
    if (!raw.id || !raw.createdAt) report.push(`פנייה ${lead.id}: הושלם מזהה/תאריך חסר`);
    store.addLead(lead);
    counts.leads++;
  }
  for (const r of shape.reminders as Reminder[]) {
    const id = r.id || randomUUID();
    if (hasHiddenChars(r.noteHe)) report.push(`תזכורת ${id}: הטקסט נוקה מתווים נסתרים`);
    store.addReminder({ ...r, id, noteHe: cleanText(r.noteHe, { multiline: true }) });
    counts.reminders++;
  }
  for (const g of shape.guides) {
    if (g.slug) {
      store.upsertGuide(g);
      counts.guides++;
    } else report.push("מדריך ללא מזהה לא יובא");
  }
  for (const p of shape.projects) {
    if (p.slug) {
      store.upsertProject(p);
      counts.projects++;
    } else report.push("פרויקט ללא מזהה לא יובא");
  }
  store.saveQuotes(shape.quotes.map((q, i) => ({ ...q, id: q.id || `q${i + 1}` })));
  counts.testimonials = shape.quotes.length;
  store.saveClients(shape.clients.map((c, i) => ({ ...c, id: c.id || `c${i + 1}` })));
  counts.clients = shape.clients.length;

  store.saveSettings(shape.settings);
  store.saveMedia(shape.media);
  store.saveTelegramState(shape.telegramState);
  for (const entry of shape.telegramLog.slice(-300)) store.appendTelegramLog(entry);
  for (const [chatId, turns] of Object.entries(shape.telegramConvos)) store.saveTelegramConvo(chatId, turns);
  for (const [key, v] of Object.entries(shape.aiFeedback)) {
    for (let n = 0; n < (v.up ?? 0); n++) store.addAiFeedbackVote(key, "up");
    for (let n = 0; n < (v.down ?? 0); n++) store.addAiFeedbackVote(key, "down");
  }
  for (const [day, entry] of Object.entries(shape.analytics)) {
    store.trackPageviews({ day, paths: entry.paths ?? {}, visitors: entry.visitors ?? [] });
  }
  return counts;
}
