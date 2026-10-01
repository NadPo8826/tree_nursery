"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { repo } from "@/lib/db";
import type { LeadStatus, Quote, Settings } from "@/lib/db";
import { AI_MODELS, isValidAiChoice } from "@/lib/ai-models";
import {
  DEFAULT_SECRETARY_SYSTEM,
  DEFAULT_TOOL_NURSERY_INFO,
  DEFAULT_TOOL_SAVE_LEAD,
  DEFAULT_TOOL_SEARCH_TREES,
  DEFAULT_VISITOR_SYSTEM,
} from "@/lib/ai-prompts";
import type { MediaSlide } from "@/lib/db/store";
import type { Guide, Project, Tree } from "@/lib/types";
import { headers } from "next/headers";
import {
  checkPassword,
  clearPendingLogin,
  createSession,
  destroySession,
  getPendingLogin,
  isAuthenticated,
  isTelegramLoginAvailable,
  issueTelegramLoginCode,
  setPendingLogin,
  verifyTelegramLoginCode,
} from "@/lib/auth";
import { adminEntries, findAdminByName, tgSend } from "@/lib/telegram";
import { MAX_IMAGE_BYTES, saveImage } from "@/lib/uploads";
import { legacyPromo } from "@/lib/db/tree-adapter";

async function requireAdmin(): Promise<void> {
  if (!(await isAuthenticated())) redirect("/admin/login");
}

// Brute-force guard on login: 5 failures per IP per 15 minutes.
const loginFails = new Map<string, number[]>();
const LOGIN_WINDOW_MS = 15 * 60_000;

function loginCodeMessage(code: string): string {
  return `קוד הכניסה שלך לניהול האתר: ${code}\nתקף ל־5 דקות. אם לא ניסית להתחבר עכשיו — התעלם מההודעה.`;
}

/**
 * "wait" = throttled (a code went out under a minute ago, or the per-user
 * cap is reached) — the last code sent is still the one to use.
 * A Telegram outage must fail the login gracefully, never 500 it.
 */
async function sendLoginCode(
  username: string,
  chatId: string,
): Promise<"sent" | "wait" | "failed"> {
  const code = issueTelegramLoginCode(username);
  if (!code) return "wait";
  try {
    await tgSend(chatId, loginCodeMessage(code));
    return "sent";
  } catch (e) {
    console.error("login code send failed:", e);
    return "failed";
  }
}

export async function loginAction(formData: FormData): Promise<void> {
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const fails = (loginFails.get(ip) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);
  if (fails.length >= 5) redirect("/admin/login?error=locked");
  const recordFail = () => {
    fails.push(now);
    loginFails.set(ip, fails);
    if (loginFails.size > 1000) loginFails.clear();
  };

  const step = String(formData.get("step") ?? "password");

  // ---- screen 2: verify the one-time code --------------------------------
  if (step === "otp" || step === "resend" || step === "restart") {
    if (step === "restart") {
      await clearPendingLogin();
      redirect("/admin/login");
    }
    const username = await getPendingLogin();
    // pending cookie gone (expired / cleared) — back to screen 1
    if (!username) redirect("/admin/login?error=expired");

    if (step === "resend") {
      // the signed pending cookie is proof of a fresh password check
      const admin = await findAdminByName(username);
      const sent = admin ? await sendLoginCode(admin.name, admin.chatId) : "sent";
      if (sent === "failed") redirect("/admin/login?step=otp&error=send");
      if (sent === "wait") redirect("/admin/login?step=otp&error=wait");
      redirect("/admin/login?step=otp&tg=sent");
    }

    const otp = String(formData.get("otp") ?? "");
    if (!verifyTelegramLoginCode(username, otp)) {
      recordFail();
      redirect("/admin/login?step=otp&error=1");
    }
    loginFails.delete(ip);
    await clearPendingLogin();
    await createSession();
    redirect("/admin");
  }

  // ---- screen 1: username + password -------------------------------------
  const password = String(formData.get("password") ?? "");
  const username = String(formData.get("username") ?? "").trim();

  if (!(await isTelegramLoginAvailable())) {
    // no bot / no named admins yet — password-only so a fresh setup can get in
    if (!checkPassword(password)) {
      recordFail();
      redirect("/admin/login?error=1");
    }
    loginFails.delete(ip);
    await createSession();
    redirect("/admin");
  }

  const admin = await findAdminByName(username);
  // one generic error for bad username OR bad password — never reveal which
  if (!checkPassword(password) || !admin) {
    recordFail();
    redirect("/admin/login?error=1");
  }
  const sent = await sendLoginCode(admin!.name, admin!.chatId);
  if (sent === "failed") redirect("/admin/login?error=send");
  await setPendingLogin(admin!.name);
  redirect(sent === "wait" ? "/admin/login?step=otp&error=wait" : "/admin/login?step=otp");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/admin/login");
}

function num(formData: FormData, key: string, fallback = 0): number {
  const v = Number(formData.get(key));
  return Number.isFinite(v) ? v : fallback;
}

export async function saveTreeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  if (!slug) return;
  const existing = await repo.getTree(slug);

  const saleType = (formData.get("saleType") ??
    existing?.saleType ??
    "stock") as Tree["saleType"];

  const tree: Tree = {
    slug,
    code: String(formData.get("code") ?? existing?.code ?? "").trim(),
    nameHe: String(formData.get("nameHe") ?? existing?.nameHe ?? "").trim(),
    speciesLatin: String(
      formData.get("speciesLatin") ?? existing?.speciesLatin ?? "",
    ).trim(),
    categoryHe: String(
      formData.get("categoryHe") ?? existing?.categoryHe ?? "",
    ).trim(),
    storyHe: String(formData.get("storyHe") ?? existing?.storyHe ?? "").trim(),
    aiNotesHe: String(formData.get("aiNotesHe") ?? existing?.aiNotesHe ?? "")
      .trim()
      .slice(0, 1500),
    // specs persist in the DB regardless of sale type (so flipping a tree
    // unique↔stock never loses data); the site and the AI tool display
    // them only for one-of-a-kind trees — the gating lives at the presentation layer
    heightM: num(formData, "heightM", existing?.heightM ?? 0),
    trunkDiameterCm: num(
      formData,
      "trunkDiameterCm",
      existing?.trunkDiameterCm ?? 0,
    ),
    ageYears: num(formData, "ageYears", existing?.ageYears ?? 0),
    rootBallWeightKg:
      num(formData, "rootBallWeightKg", existing?.rootBallWeightKg ?? 0) ||
      undefined,
    requirementsHe:
      String(
        formData.get("requirementsHe") ?? existing?.requirementsHe ?? "",
      ).trim() || undefined,
    price: num(formData, "price", existing?.price ?? 0),
    promoPrice: num(formData, "promoPrice", existing?.promoPrice ?? 0) || undefined,
    // per-tree price hiding is gone (catalog v2): a hidden price would be erased
    priceMode: "from",
    saleType,
    // one-of-a-kind trees use a shown/hidden checkbox; stock uses the במלאי/אזל select
    availability: formData.has("displayed")
      ? "available"
      : saleType === "unique" && formData.has("saleType")
        ? "sold"
        : ((formData.get("availability") ??
            existing?.availability ??
            "available") as Tree["availability"]),
    // "first on homepage" is a one-of-a-kind-only concept
    featured: saleType === "unique" && formData.get("featured") === "on",
    photos: existing?.photos ?? [],
  };
  if (!tree.nameHe) return;
  // same promo rule as the bot and the store: a promo outside 1–70% is refused
  // rather than silently dropped (phase 4's editor shows the reason inline)
  if (legacyPromo(tree.price > 0 ? tree.price : null, tree.promoPrice).kind === "invalid") return;

  // The tag number is identity, not homework: auto-assign the next free one.
  if (!tree.code) {
    const taken = (await repo.getTrees()).map((t) => Number(t.code) || 0);
    tree.code = String(Math.max(100, ...taken) + 1);
  }

  await repo.upsertTree(tree);
  revalidatePath("/admin/trees");
  revalidatePath("/catalog");
  revalidatePath("/");
}

export async function deleteTreeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteTree(slug);
    revalidatePath("/admin/trees");
    revalidatePath("/catalog");
  }
}

export async function setLeadStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as LeadStatus;
  if (id && ["new", "contacted", "visited", "planted"].includes(status)) {
    await repo.setLeadStatus(id, status);
    revalidatePath("/admin/leads");
  }
}

export async function deleteLeadAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (id) {
    await repo.deleteLead(id);
    revalidatePath("/admin/leads");
  }
}

export async function uploadTreePhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const file = formData.get("photo");
  const tree = await repo.getTree(slug);
  if (!tree || !(file instanceof File) || file.size === 0) return;
  const url = await saveImage(Buffer.from(await file.arrayBuffer()), slug);
  if (!url) return;

  tree.photos = [...tree.photos, url];
  await repo.upsertTree(tree);
  revalidatePath("/", "layout");
}

export async function removeTreePhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const photo = String(formData.get("photo") ?? "");
  const tree = await repo.getTree(slug);
  if (!tree) return;
  tree.photos = tree.photos.filter((p) => p !== photo);
  await repo.upsertTree(tree);
  revalidatePath("/", "layout");
}

async function saveUpload(file: File, prefix: string): Promise<string | null> {
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) return null;
  return saveImage(Buffer.from(await file.arrayBuffer()), prefix);
}

export async function addHeroSlideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const media = await repo.getMedia();
  const labelHe = String(formData.get("labelHe") ?? "").trim();
  const videoUrl = String(formData.get("videoUrl") ?? "").trim();
  const file = formData.get("image");

  let slide: MediaSlide | null = null;
  if (videoUrl) {
    slide = { id: randomUUID(), kind: "video", url: videoUrl, labelHe };
  } else if (file instanceof File && file.size > 0) {
    const url = await saveUpload(file, "hero");
    if (url) slide = { id: randomUUID(), kind: "image", url, labelHe };
  }
  if (!slide) return;

  media.heroSlides.push(slide);
  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

export async function removeHeroSlideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const media = await repo.getMedia();
  media.heroSlides = media.heroSlides.filter((s) => s.id !== id);
  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

const SEASON_KEYS = ["winter", "spring", "summer", "autumn"] as const;

export async function setSectionImageAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const section = String(formData.get("section") ?? "");
  const media = await repo.getMedia();

  const seasonKey = SEASON_KEYS.find((k) => section === `season_${k}`);
  const isBand = section === "aerialImage" || section === "transplantImage";
  if (!seasonKey && !isBand) return;

  const file = formData.get("image");
  let value: string | null = "";
  if (formData.get("clear") !== "1") {
    value = file instanceof File ? await saveUpload(file, section) : null;
    if (value === null) return;
  }

  if (seasonKey) media.seasonImages[seasonKey] = value;
  else if (isBand) media[section as "aerialImage" | "transplantImage"] = value;

  await repo.saveMedia(media);
  revalidatePath("/", "layout");
}

export async function uploadProjectPhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const projects = await repo.getProjects();
  const project = projects.find((p) => p.slug === slug);
  const file = formData.get("photo");
  if (!project || !(file instanceof File)) return;
  const url = await saveUpload(file, `project-${slug}`);
  if (!url) return;
  project.imageUrl = url;
  await repo.upsertProject(project);
  revalidatePath("/", "layout");
}

export async function saveGuideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  const titleHe = String(formData.get("titleHe") ?? "").trim();
  if (!slug || !titleHe) return;
  const guide: Guide = {
    slug,
    titleHe,
    categoryHe: String(formData.get("categoryHe") ?? "").trim(),
    minutes: num(formData, "minutes", 5),
    excerptHe: String(formData.get("excerptHe") ?? "").trim(),
    bodyMd: String(formData.get("bodyMd") ?? ""),
    published: formData.get("published") === "on",
  };
  await repo.upsertGuide(guide);
  revalidatePath("/", "layout");
}

export async function deleteGuideAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteGuide(slug);
    revalidatePath("/", "layout");
  }
}

export async function saveProjectAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  const titleHe = String(formData.get("titleHe") ?? "").trim();
  if (!slug || !titleHe) return;
  const existing = (await repo.getProjects()).find((p) => p.slug === slug);
  const project: Project = {
    slug,
    titleHe,
    imageUrl: existing?.imageUrl,
    cityHe: String(formData.get("cityHe") ?? "").trim(),
    mapX: num(formData, "mapX", 100),
    mapY: num(formData, "mapY", 200),
    year: num(formData, "year", new Date().getFullYear()),
    storyHe: String(formData.get("storyHe") ?? "").trim(),
    metaHe: String(formData.get("metaHe") ?? "").trim(),
    published: formData.get("published") === "on",
  };
  await repo.upsertProject(project);
  revalidatePath("/", "layout");
}

export async function deleteProjectAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteProject(slug);
    revalidatePath("/", "layout");
  }
}

export async function saveSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const current = await repo.getSettings();
  const settings: Settings = {
    ...current,
    siteName: String(formData.get("siteName") ?? current.siteName).trim(),
    tagline: String(formData.get("tagline") ?? current.tagline).trim(),
    phone: String(formData.get("phone") ?? current.phone).trim(),
    proPhone: String(formData.get("proPhone") ?? current.proPhone).trim(),
    whatsapp: String(formData.get("whatsapp") ?? current.whatsapp).trim(),
    email: String(formData.get("email") ?? current.email).trim(),
    hoursHe: String(formData.get("hoursHe") ?? current.hoursHe).trim(),
    addressHe: String(formData.get("addressHe") ?? current.addressHe).trim().slice(0, 200),
    navCoords: String(formData.get("navCoords") ?? current.navCoords)
      .trim()
      .slice(0, 50),
    showPrices: formData.get("showPrices") === "on",
    showQuotes: formData.get("showQuotes") === "on",
    showClients: formData.get("showClients") === "on",
  };
  await repo.saveSettings(settings);
  revalidatePath("/", "layout"); // prices affect every page
}

export async function addClientAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const nameHe = String(formData.get("nameHe") ?? "").trim().slice(0, 80);
  const file = formData.get("logo");
  let logoUrl = "";
  if (file instanceof File && file.size > 0) {
    logoUrl = (await saveUpload(file, "client")) ?? "";
  }
  if (!nameHe && !logoUrl) return; // a client needs a name, a logo, or both
  const clients = await repo.getClients();
  await repo.saveClients([
    ...clients,
    { id: randomUUID(), nameHe, logoUrl },
  ]);
  revalidatePath("/", "layout");
}

export async function deleteClientAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const clients = await repo.getClients();
  await repo.saveClients(clients.filter((c) => c.id !== id));
  revalidatePath("/", "layout");
}

export async function saveQuoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "") || randomUUID();
  const textHe = String(formData.get("textHe") ?? "").trim().slice(0, 600);
  const citeHe = String(formData.get("citeHe") ?? "").trim().slice(0, 120);
  if (!textHe) return;
  const quotes = await repo.getQuotes();
  const next: Quote = {
    id,
    textHe,
    citeHe,
    published: formData.get("published") === "on",
  };
  const i = quotes.findIndex((q) => q.id === id);
  if (i >= 0) quotes[i] = next;
  else quotes.push(next);
  await repo.saveQuotes(quotes);
  revalidatePath("/", "layout");
}

export async function saveTelegramSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const current = await repo.getSettings();
  const digestHour = num(formData, "digestHour", current.digestHour);
  const weeklyDay = num(formData, "weeklyDay", current.weeklyDay);
  await repo.saveSettings({
    ...current,
    digestHour: digestHour >= 0 && digestHour <= 23 ? digestHour : -1,
    nagAfterHours: Math.max(0, num(formData, "nagAfterHours", current.nagAfterHours)),
    weeklyDay: weeklyDay >= 0 && weeklyDay <= 6 ? weeklyDay : -1,
    weeklyHour: Math.min(23, Math.max(0, num(formData, "weeklyHour", current.weeklyHour))),
    convoTimeoutMin: Math.max(5, num(formData, "convoTimeoutMin", current.convoTimeoutMin)),
    quoteTemplateHe: String(formData.get("quoteTemplateHe") ?? current.quoteTemplateHe)
      .trim()
      .slice(0, 4000),
  });
  revalidatePath("/admin/telegram");
}

export async function addTelegramAdminAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("chatId") ?? "").trim();
  if (!/^-?\d{5,15}$/.test(id)) return; // Telegram chat IDs are numeric
  // username doubles as the login identity — letters/digits/_/- only
  // (":" and "," would break the storage format)
  const name = String(formData.get("name") ?? "").trim();
  if (!/^[\p{L}\p{N}_-]{2,20}$/u.test(name)) return;
  const existing = await adminEntries();
  // both must be unique: the chat id (one identity per person) and the
  // username (login lookup must resolve to exactly one chat)
  if (
    existing.some(
      (e) => e.chatId === id || (e.name && e.name.toLowerCase() === name.toLowerCase()),
    )
  ) {
    return;
  }
  const current = await repo.getSettings();
  const entries = current.telegramAdminIds
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  entries.push(`${name}:${id}`);
  await repo.saveSettings({ ...current, telegramAdminIds: entries.join(",") });
  revalidatePath("/admin/telegram");
}

export async function removeTelegramAdminAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("chatId") ?? "").trim();
  const current = await repo.getSettings();
  // entries may be "name:id" or legacy bare "id" — match on the id part
  const entries = current.telegramAdminIds
    .split(",")
    .map((s) => s.trim())
    .filter((entry) => entry && entry.split(":").pop() !== id);
  await repo.saveSettings({ ...current, telegramAdminIds: entries.join(",") });
  revalidatePath("/admin/telegram");
}

export async function deleteQuoteAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  await repo.saveQuotes((await repo.getQuotes()).filter((q) => q.id !== id));
  revalidatePath("/", "layout");
}

function promptOverride(
  formData: FormData,
  field: string,
  defaultText: string,
  fallback: string,
): string {
  const raw = formData.get(field);
  if (typeof raw !== "string") return fallback;
  const text = raw.trim().slice(0, 8000);
  return text === defaultText.trim() ? "" : text;
}

export async function saveAiSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const current = await repo.getSettings();
  const settings: Settings = {
    ...current,
    // caps are clamped to sane floors so a typo can't disable the chat
    aiDailyLimit: Math.max(10, num(formData, "aiDailyLimit", current.aiDailyLimit)),
    aiIpDailyLimit: Math.max(3, num(formData, "aiIpDailyLimit", current.aiIpDailyLimit)),
    aiIpMinuteLimit: Math.max(1, num(formData, "aiIpMinuteLimit", current.aiIpMinuteLimit)),
    aiInfoHe: String(formData.get("aiInfoHe") ?? current.aiInfoHe).trim().slice(0, 4000),
    aiPrompts: {
      // text identical to the built-in default is stored as "" so future
      // default improvements apply automatically; edits are kept verbatim
      visitorSystem: promptOverride(formData, "promptVisitorSystem", DEFAULT_VISITOR_SYSTEM, current.aiPrompts.visitorSystem),
      toolSearchTrees: promptOverride(formData, "promptToolSearchTrees", DEFAULT_TOOL_SEARCH_TREES, current.aiPrompts.toolSearchTrees),
      toolNurseryInfo: promptOverride(formData, "promptToolNurseryInfo", DEFAULT_TOOL_NURSERY_INFO, current.aiPrompts.toolNurseryInfo),
      toolSaveLead: promptOverride(formData, "promptToolSaveLead", DEFAULT_TOOL_SAVE_LEAD, current.aiPrompts.toolSaveLead),
      secretarySystem: promptOverride(formData, "promptSecretarySystem", DEFAULT_SECRETARY_SYSTEM, current.aiPrompts.secretarySystem),
    },
  };
  const [aiProvider, aiModel] = String(formData.get("aiChoice") ?? "").split("|");
  if (isValidAiChoice(aiProvider, aiModel)) {
    settings.aiProvider = aiProvider;
    settings.aiModel = aiModel;
  }
  const secretaryModel = String(formData.get("aiSecretaryModel") ?? "");
  if (
    [...AI_MODELS.anthropic, ...AI_MODELS.gemini].some(
      (m) => m.id === secretaryModel,
    )
  ) {
    settings.aiSecretaryModel = secretaryModel;
  }
  await repo.saveSettings(settings);
  revalidatePath("/admin/ai");
}
