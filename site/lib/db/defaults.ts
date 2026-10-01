import { site } from "@/lib/site";
import { defaultMedia, emptyAiPrompts } from "./store";
import type { Settings, SiteMedia, TelegramState } from "./store";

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
