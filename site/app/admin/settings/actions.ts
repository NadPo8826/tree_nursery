"use server";

import { revalidatePath } from "next/cache";
import { repo } from "@/lib/db";
import type { Settings } from "@/lib/db";
import { AI_MODELS, isValidAiChoice } from "@/lib/ai-models";
import {
  DEFAULT_SECRETARY_SYSTEM,
  DEFAULT_TOOL_NURSERY_INFO,
  DEFAULT_TOOL_SAVE_LEAD,
  DEFAULT_TOOL_SEARCH_TREES,
  DEFAULT_VISITOR_SYSTEM,
} from "@/lib/ai-prompts";
import { adminEntries } from "@/lib/telegram";
import { requireAdmin } from "@/lib/admin-guard";
import { formNumber } from "@/lib/form-values";

/** Site, Telegram and AI settings. Every action checks the session first. */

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

export async function saveTelegramSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const current = await repo.getSettings();
  const digestHour = formNumber(formData, "digestHour", current.digestHour);
  const weeklyDay = formNumber(formData, "weeklyDay", current.weeklyDay);
  await repo.saveSettings({
    ...current,
    digestHour: digestHour >= 0 && digestHour <= 23 ? digestHour : -1,
    nagAfterHours: Math.max(0, formNumber(formData, "nagAfterHours", current.nagAfterHours)),
    weeklyDay: weeklyDay >= 0 && weeklyDay <= 6 ? weeklyDay : -1,
    weeklyHour: Math.min(23, Math.max(0, formNumber(formData, "weeklyHour", current.weeklyHour))),
    convoTimeoutMin: Math.max(5, formNumber(formData, "convoTimeoutMin", current.convoTimeoutMin)),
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
    aiDailyLimit: Math.max(10, formNumber(formData, "aiDailyLimit", current.aiDailyLimit)),
    aiIpDailyLimit: Math.max(3, formNumber(formData, "aiIpDailyLimit", current.aiIpDailyLimit)),
    aiIpMinuteLimit: Math.max(1, formNumber(formData, "aiIpMinuteLimit", current.aiIpMinuteLimit)),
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
