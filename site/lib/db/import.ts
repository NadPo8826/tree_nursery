import { randomUUID } from "crypto";
import { israelToday } from "@/lib/catalog";
import { cleanText, ITEM_SLUG, validateItem } from "@/lib/catalog-validate";
import { isUploadedPhoto } from "@/lib/uploads";
import type { CatalogItem } from "@/lib/types";
import { createItemRepo } from "./items";
import type { Db } from "./sqlite";
import { createSyncStore, ensureCategoryForName } from "./sqlite-store";
import type { DbShape, Lead, Reminder } from "./store";
import { itemFromTree } from "./tree-adapter";

export const VETERANS_SLUG = "דיירים-ותיקים";
export const VETERANS_INTRO = "עצים יחידים במינם — כל אחד קיים פעם אחת, עם סיפור משלו, ונמכר אחד־אחד.";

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
    if (clean !== raw.trim()) report.push(`${label}: ${field} נוקה מתווים נסתרים`);
    fixed[field] = clean.length > max ? clean.slice(0, max) : clean;
    if (clean.length > max) report.push(`${label}: ${field} קוצר ל־${max} תווים`);
  }
  if (fixed.nameHe.length < 2) {
    fixed.nameHe = "ללא שם";
    report.push(`${label}: שם חסר — הוגדר "ללא שם"`);
  }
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

  items.upsertCategory({
    slug: VETERANS_SLUG,
    nameHe: "דיירים ותיקים",
    kind: "tree",
    introHe: VETERANS_INTRO,
    sort: 0,
    system: "veterans",
  });
  shape.trees.forEach((tree, i) => {
    const categorySlug = ensureCategoryForName(items, tree.categoryHe);
    const draft = repairItem({ ...itemFromTree(tree, undefined, categorySlug, i), rev: 1 }, i, report);
    const checked = validateItem(draft, today);
    if (!checked.ok) {
      report.push(`${draft.slug}: לא יובא — ${checked.errors.join("; ")}`);
      return;
    }
    items.insertItem(checked.value);
    counts.items++;
  });
  counts.categories = items.listCategories().length;

  for (const raw of shape.leads) {
    // leads are never dropped: missing ids/dates are filled, text is cleaned
    const lead: Lead = {
      ...raw,
      id: raw.id || randomUUID(),
      createdAt: raw.createdAt || new Date(0).toISOString(),
      name: cleanText(raw.name),
      phone: cleanText(raw.phone),
      message: cleanText(raw.message, { multiline: true }),
      interest: cleanText(raw.interest),
      status: raw.status ?? "new",
      items: Array.isArray(raw.items) ? raw.items : [],
    };
    if (!raw.id || !raw.createdAt) report.push(`פנייה ${lead.id}: הושלם מזהה/תאריך חסר`);
    store.addLead(lead);
    counts.leads++;
  }
  for (const r of shape.reminders as Reminder[]) {
    store.addReminder({ ...r, id: r.id || randomUUID() });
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
