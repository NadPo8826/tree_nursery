import { site } from "@/lib/site";
import { trees as seedTrees } from "@/data/trees";
import { quotes as seedQuotes } from "@/data/quotes";
import { guides as seedGuides } from "@/data/guides";
import { projects as seedProjects } from "@/data/projects";
import type { LegacyTree } from "./legacy-tree";
import { defaultMedia, emptyAiPrompts } from "./store";
import type { DbShape, Quote, Settings, SiteMedia, TelegramState } from "./store";

export const defaultSettings: Settings = {
  siteName: site.name,
  tagline: site.tagline,
  phone: "04-6300000",
  proPhone: "04-6300001",
  whatsapp: "9725200000000", // international format, no plus
  email: "info@example.co.il",
  hoursHe: "א׳–ה׳ 8:00–16:00 · ו׳ 8:00–12:00 · בתיאום מראש",
  addressHe: "",
  navCoords: "",
  dunams: 120,
  speciesCount: 38,
  showPrices: true,
  aiProvider: "anthropic",
  aiModel: "claude-sonnet-5",
  aiSecretaryModel: "claude-opus-5",
  aiDailyLimit: 400,
  aiIpDailyLimit: 60,
  aiIpMinuteLimit: 8,
  // Deliberately empty: only the owner writes facts about the nursery.
  // Until filled in /admin/ai, the AI refers such questions to the phone.
  aiInfoHe: "",
  aiPrompts: { ...emptyAiPrompts },
  showQuotes: true,
  showClients: true,
  telegramAdminIds: "",
  digestHour: 8,
  nagAfterHours: 48,
  quoteTemplateHe: "",
  weeklyDay: 5, // Friday
  weeklyHour: 9,
  convoTimeoutMin: 30,
};

export const emptyTelegramState: TelegramState = { lastDigestDate: "", naggedLeadIds: [] };

/** Stored settings over defaults — fields added in newer versions appear. */
export function normalizeSettings(stored: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings,
    ...stored,
    aiPrompts: { ...emptyAiPrompts, ...stored.aiPrompts },
  };
}

export function normalizeMedia(stored: Partial<SiteMedia> = {}): SiteMedia {
  return {
    ...defaultMedia,
    ...stored,
    seasonImages: { ...defaultMedia.seasonImages, ...stored.seasonImages },
  };
}

export function normalizeTelegramState(stored: Partial<TelegramState> = {}): TelegramState {
  return { ...emptyTelegramState, ...stored, naggedLeadIds: stored.naggedLeadIds ?? [] };
}

export function seedTestimonials(): Quote[] {
  return seedQuotes.map((q, i) => ({ id: `q${i + 1}`, textHe: q.textHe, citeHe: q.citeHe, published: true }));
}

/** First-run development data (never used in production). */
export function seedDbShape(): DbShape {
  return {
    trees: seedTrees,
    leads: [],
    settings: defaultSettings,
    guides: seedGuides,
    projects: seedProjects,
    media: { ...defaultMedia },
    reminders: [],
    aiFeedback: {},
    clients: [],
    quotes: seedTestimonials(),
    telegramState: { ...emptyTelegramState },
    telegramLog: [],
    telegramConvos: {},
    analytics: {},
  };
}

/**
 * A db.json from any version of the file store, with missing collections
 * defaulted exactly as the file store did. Throws on a structurally wrong
 * file — the migration then aborts without touching anything.
 */
export function normalizeDbShape(raw: unknown): DbShape {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("db.json: expected an object");
  const r = raw as Record<string, unknown>;
  const list = <T>(key: string): T[] => {
    const v = r[key];
    if (v === undefined) return [];
    if (!Array.isArray(v)) throw new Error(`db.json: "${key}" must be a list`);
    return v as T[];
  };
  const record = <T extends object>(key: string): Partial<T> => {
    const v = r[key];
    if (v === undefined) return {};
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(`db.json: "${key}" must be an object`);
    return v as Partial<T>;
  };
  return {
    trees: list<LegacyTree>("trees"),
    leads: list<DbShape["leads"][number]>("leads"),
    settings: normalizeSettings(record<Settings>("settings")),
    guides: list("guides"),
    projects: list("projects"),
    media: normalizeMedia(record<SiteMedia>("media")),
    reminders: list("reminders"),
    aiFeedback: record<DbShape["aiFeedback"]>("aiFeedback") as DbShape["aiFeedback"],
    clients: list("clients"),
    quotes: r.quotes === undefined ? seedTestimonials() : list<Quote>("quotes"),
    telegramState: normalizeTelegramState(record<TelegramState>("telegramState")),
    telegramLog: list("telegramLog"),
    telegramConvos: record<DbShape["telegramConvos"]>("telegramConvos") as DbShape["telegramConvos"],
    analytics: record<DbShape["analytics"]>("analytics") as DbShape["analytics"],
  };
}
