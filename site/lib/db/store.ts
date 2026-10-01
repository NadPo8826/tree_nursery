import type { PageviewBatch } from "@/lib/track-paths";
import type { LegacyLeadItem } from "@/lib/lead-items";
import type { Availability, CatalogItem, Category, Guide, LeadItem, Project, Promo } from "@/lib/types";
import type { LeadKind } from "@/lib/lead-lifecycle";
import type { LegacyTree } from "./legacy-tree";

/** Lead captured from any channel (form / RFQ / AI chat). */
/** "planted" and "irrelevant" close a lead (it moves to the archive). */
export type LeadStatus = "new" | "contacted" | "visited" | "planted" | "irrelevant";
export type LeadChannel =
  | "form"
  | "rfq"
  | "ai_chat"
  | "whatsapp_click"
  | "manual"; // created by the owner via the Telegram secretary (phone contact etc.)

/** A quote the secretary sent for this lead — shown on the admin lead card. */
export interface SentQuote {
  at: string; // ISO
  body: string;
  via: "email" | "telegram"; // telegram = delivered to the owner to forward
}

export interface LeadPageQuery {
  view: "active" | "archive";
  /** One tab of the open leads; omitted = all of them. */
  kind?: LeadKind;
  page: number;
  pageSize: number;
}

export interface Lead {
  id: string;
  createdAt: string; // ISO
  name: string;
  phone: string;
  email?: string;
  message: string;
  interest: string;
  /** Contact-form topic key (LEAD_TOPICS); absent on RFQ/chat/legacy leads. */
  topic?: string;
  items: LeadItem[];
  channel: LeadChannel;
  sourcePage: string;
  isPro: boolean;
  status: LeadStatus;
  quotesSent?: SentQuote[];
  /** When it was marked planted / not relevant (lib/lead-lifecycle). */
  closedAt?: string;
  /** Personal details erased under the retention rule. */
  anonymizedAt?: string;
}

/** A reminder the owner sets via the Telegram secretary. */
export interface Reminder {
  id: string;
  createdAt: string;
  dueAt: string; // ISO
  noteHe: string;
  leadId?: string;
  done: boolean;
}

/** Owner-editable settings (mirrors the `settings` table). */
export interface Settings {
  siteName: string;
  tagline: string;
  phone: string;
  proPhone: string;
  whatsapp: string;
  email: string;
  hoursHe: string;
  /** Display address; also the navigation query when no coords are set. */
  addressHe: string;
  /** Optional "lat,lng" — precise pin for Waze/Google Maps (rural roads!). */
  navCoords: string;
  dunams: number;
  speciesCount: number;
  /** Global switch: when false, no prices appear anywhere on the site. */
  showPrices: boolean;
  /** AI engine behind the visitor chat — picked in /admin/ai. */
  aiProvider: "anthropic" | "gemini";
  aiModel: string;
  /** The Telegram secretary's model (Claude only — it emails in the owner's name). */
  aiSecretaryModel: string;
  /** Chat abuse/spend caps, editable in /admin/ai. */
  aiDailyLimit: number; // total messages/day, all visitors
  aiIpDailyLimit: number; // messages/day per visitor (IP)
  aiIpMinuteLimit: number; // messages/minute per visitor (IP)
  /**
   * Free-text facts the AI may state about the nursery (process, cranes,
   * warranty, service area…). The AI knows ONLY the catalog, the contact
   * settings, and this text — nothing else is hardcoded.
   */
  aiInfoHe: string;
  /**
   * Prompt overrides, editable in /admin/ai. Empty string = use the
   * built-in default from lib/ai-prompts.ts (which is also the safety
   * guardrail text — the admin UI warns before editing).
   */
  aiPrompts: AiPromptOverrides;
  /** Homepage section visibility switches. */
  showQuotes: boolean; // "מה אומרים עלינו"
  showClients: boolean; // "בין לקוחותינו"
  /**
   * Telegram secretary config (/admin/telegram). Admin chat IDs here are
   * combined with the env-var list (env = tamper-proof bootstrap).
   */
  telegramAdminIds: string; // comma-separated "username:chatId" (legacy bare IDs ok)
  digestHour: number; // Israel-time hour for the morning digest; -1 = off
  nagAfterHours: number; // nag when a lead stays "new" this long; 0 = off
  quoteTemplateHe: string; // owner's quote-email template for the secretary
  weeklyDay: number; // Israel weekday for the weekly summary (0=Sun..6=Sat); -1 = off
  weeklyHour: number; // Israel-time hour for the weekly summary
  convoTimeoutMin: number; // minutes of silence after which a secretary conversation is considered over
}

/** Cron bookkeeping so the digest fires once a day and nags fire once a lead. */
export interface TelegramState {
  lastDigestDate: string; // YYYY-MM-DD Israel time
  naggedLeadIds: string[];
  lastBackupDate?: string; // YYYY-MM-DD — nightly database backup marker
  lastWeeklyDate?: string; // YYYY-MM-DD — weekly summary marker
}

/**
 * First-party, privacy-light analytics: per-day pageview counts per path and
 * daily unique visitors (daily-salted hashes — no raw IPs, no cookies).
 * Kept 90 days.
 */
export interface AnalyticsDay {
  paths: Record<string, number>;
  visitors: string[]; // salted hashes, capped
}
export type Analytics = Record<string, AnalyticsDay>; // key = YYYY-MM-DD

/** A stored secretary conversation turn (persisted so context survives restarts). */
export interface ConvoTurn {
  role: "user" | "assistant";
  content: string;
  at: string; // ISO
}

/** One line in the secretary's activity log (/admin/telegram). */
export interface TelegramLogEntry {
  at: string; // ISO
  kind: "in" | "out" | "cron";
  chatId?: string;
  text: string;
}

/** A client shown in the homepage strip — logo, text, or both. */
export interface ClientEntry {
  id: string;
  nameHe: string;
  logoUrl: string;
}

/** Client testimonial ("מה אומרים עלינו") — managed in /admin/quotes. */
export interface Quote {
  id: string;
  textHe: string;
  citeHe: string;
  published: boolean;
}

export interface AiPromptOverrides {
  visitorSystem: string;
  toolSearchTrees: string;
  toolNurseryInfo: string;
  toolSaveLead: string;
  secretarySystem: string;
}

export const emptyAiPrompts: AiPromptOverrides = {
  visitorSystem: "",
  toolSearchTrees: "",
  toolNurseryInfo: "",
  toolSaveLead: "",
  secretarySystem: "",
};

/** Like/dislike tallies for AI replies, keyed by "provider/model". */
export type AiFeedback = Record<string, { up: number; down: number }>;

/** A hero-gallery slide: uploaded image or a video URL (mp4/YouTube/Vimeo). */
export interface MediaSlide {
  id: string;
  kind: "image" | "video";
  url: string;
  labelHe: string;
}

export type SeasonKey = "winter" | "spring" | "summer" | "autumn";

/** Owner-managed site media (homepage gallery + section images). */
export interface SiteMedia {
  heroSlides: MediaSlide[];
  aerialImage: string;
  transplantImage: string;
  seasonImages: Record<SeasonKey, string>;
}

export const defaultMedia: SiteMedia = {
  heroSlides: [],
  aerialImage: "",
  transplantImage: "",
  seasonImages: { winter: "", spring: "", summer: "", autumn: "" },
};

export interface DbShape {
  trees: LegacyTree[];
  /** db.json leads still carry the pre-v2 item shape. */
  leads: (Omit<Lead, "items"> & { items: LegacyLeadItem[] })[];
  settings: Settings;
  guides: Guide[];
  projects: Project[];
  media: SiteMedia;
  reminders: Reminder[];
  aiFeedback: AiFeedback;
  clients: ClientEntry[];
  quotes: Quote[];
  telegramState: TelegramState;
  telegramLog: TelegramLogEntry[];
  telegramConvos: Record<string, ConvoTurn[]>;
  analytics: Analytics;
}

/**
 * Storage backend contract — implemented by the SQLite store
 * (lib/db/sqlite-store.ts).
 */
export interface Repo {

  /** Catalog v2. Writes validate first (lib/catalog-validate) and publish after (lib/catalog-publish). */
  getItems(): Promise<CatalogItem[]>;
  getItem(slug: string): Promise<CatalogItem | undefined>;
  getCategories(): Promise<Category[]>;
  insertItem(item: Omit<CatalogItem, "rev">): Promise<CatalogItem>;
  /** Refuses a stale `rev` (ItemConflictError) — never a silent overwrite. */
  updateItem(item: CatalogItem): Promise<CatalogItem>;
  setItemStar(slug: string, starred: boolean): Promise<CatalogItem>;
  setItemAvailability(slug: string, availability: Availability): Promise<CatalogItem>;
  setItemPromo(slug: string, promo: Promo | undefined): Promise<CatalogItem>;
  deleteItem(slug: string): Promise<void>;
  upsertCategory(category: Category): Promise<void>;
  /** Refuses a category that still has items (CategoryInUseError). */
  deleteCategory(slug: string): Promise<void>;
  reorderCategories(slugs: string[]): Promise<void>;
  renameCategory(from: string, to: string): Promise<void>;
  /** Rename + edit atomically (a refused kind change leaves the slug as it was). */
  updateCategory(from: string, category: Category): Promise<void>;

  getLeads(): Promise<Lead[]>;
  addLead(lead: Lead): Promise<void>;
  setLeadStatus(id: string, status: LeadStatus): Promise<void>;
  /** One page of the admin list: open leads (optionally one tab) or the archive, newest first. */
  listLeadsPage(query: LeadPageQuery): Promise<{ leads: Lead[]; total: number; page: number; pages: number }>;
  leadCounts(): Promise<{ active: Record<LeadKind | "all", number>; archive: number }>;
  /** Erases personal details of leads finished before `cutoffIso` (retention rule); returns how many. */
  anonymizeClosedLeads(cutoffIso: string, nowIso: string): Promise<number>;
  appendLeadQuote(id: string, quote: SentQuote): Promise<void>;
  deleteLead(id: string): Promise<void>;

  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getGuides(): Promise<Guide[]>;
  upsertGuide(guide: Guide): Promise<void>;
  deleteGuide(slug: string): Promise<void>;

  getProjects(): Promise<Project[]>;
  upsertProject(project: Project): Promise<void>;
  deleteProject(slug: string): Promise<void>;

  getMedia(): Promise<SiteMedia>;
  saveMedia(media: SiteMedia): Promise<void>;

  getReminders(): Promise<Reminder[]>;
  /** Row-level writes: concurrent callers (cron, bot, buttons) never overwrite each other. */
  addReminder(reminder: Reminder): Promise<void>;
  markRemindersDone(ids: string[]): Promise<void>;

  getAiFeedback(): Promise<AiFeedback>;
  addAiFeedbackVote(key: string, vote: "up" | "down"): Promise<void>;

  getClients(): Promise<ClientEntry[]>;
  saveClients(clients: ClientEntry[]): Promise<void>;

  getQuotes(): Promise<Quote[]>;
  saveQuotes(quotes: Quote[]): Promise<void>;

  getTelegramState(): Promise<TelegramState>;
  saveTelegramState(state: TelegramState): Promise<void>;

  getTelegramLog(): Promise<TelegramLogEntry[]>;
  appendTelegramLog(entry: TelegramLogEntry): Promise<void>;

  /** Merges one flush of buffered page views (lib/track-paths.ts) into the day. */
  trackPageviews(batch: PageviewBatch): Promise<void>;
  getAnalytics(): Promise<Analytics>;

  getTelegramConvo(chatId: string): Promise<ConvoTurn[]>;
  saveTelegramConvo(chatId: string, turns: ConvoTurn[]): Promise<void>;
}
