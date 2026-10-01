import { readFile } from "node:fs/promises";
import { saveImage } from "@/lib/uploads";
import { repo } from "@/lib/db";

/**
 * Telegram transport layer — thin wrappers over the Bot API.
 *
 * Admin identity = the UNION of two lists:
 *  - TELEGRAM_ADMIN_CHAT_IDS env var (comma-separated; TELEGRAM_CHAT_ID kept
 *    as single-ID fallback) — the tamper-proof bootstrap. A hijacked admin
 *    session cannot remove these, because env changes require server access.
 *  - settings.telegramAdminIds — managed in /admin/telegram (behind MFA),
 *    for conveniently adding/removing extra admins.
 * Only these IDs get secretary access; everyone else gets a polite brush-off.
 */

/** A named admin: entries are "name:chatId" (bare "chatId" = unnamed, bot-only). */
export interface AdminEntry {
  name: string; // login username; "" = can talk to the bot but not log in by name
  chatId: string;
}

export function parseAdminEntries(raw: string): AdminEntry[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item) => {
      const sep = item.indexOf(":");
      return sep > 0
        ? { name: item.slice(0, sep).trim(), chatId: item.slice(sep + 1).trim() }
        : { name: "", chatId: item };
    })
    // private chats only: a group/channel id (negative) would make every
    // member of that group an admin of the bot and the login flow
    .filter((e) => /^\d{5,15}$/.test(e.chatId));
}

function envAdminEntries(): AdminEntry[] {
  const multi = parseAdminEntries(process.env.TELEGRAM_ADMIN_CHAT_IDS ?? "");
  const single = (process.env.TELEGRAM_CHAT_ID ?? "").trim();
  return /^\d{5,15}$/.test(single) ? [...multi, { name: "", chatId: single }] : multi;
}

export async function adminEntries(): Promise<AdminEntry[]> {
  const settings = await repo.getSettings();
  const all = [...envAdminEntries(), ...parseAdminEntries(settings.telegramAdminIds ?? "")];
  // dedupe by chat id; a named entry wins over an unnamed one
  const byId = new Map<string, AdminEntry>();
  for (const entry of all) {
    const existing = byId.get(entry.chatId);
    if (!existing || (!existing.name && entry.name)) byId.set(entry.chatId, entry);
  }
  return [...byId.values()];
}

export async function adminChatIds(): Promise<string[]> {
  return (await adminEntries()).map((e) => e.chatId);
}

/** Login lookup: username → their own Telegram chat (case-insensitive). */
export async function findAdminByName(name: string): Promise<AdminEntry | undefined> {
  const clean = name.trim().toLowerCase();
  if (!clean) return undefined;
  return (await adminEntries()).find((e) => e.name.toLowerCase() === clean);
}

export async function isAdminChat(chatId: string | number): Promise<boolean> {
  return (await adminChatIds()).includes(String(chatId));
}

/** One row = one array; e.g. [[btn],[btn,btn]] renders two rows. */
export type InlineKeyboard = { text: string; callback_data: string }[][];

/**
 * Telegram aligns each line by its first strongly-directional character, so
 * Hebrew lines that open with ✓ / emoji / digits / #id render LTR. An
 * invisible RLM (U+200F) prefix on every Hebrew-containing line forces RTL;
 * pure-Latin lines (URLs etc.) are left alone so links stay clickable.
 */
function forceRtl(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      /[֐-׿]/.test(line) && !line.startsWith("‏")
        ? `‏${line}`
        : line,
    )
    .join("\n");
}

export async function tgSend(
  chatId: string | number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const rtlText = forceRtl(text);
  // Telegram caps messages at 4096 chars — split long secretary answers;
  // the keyboard rides on the last chunk so it sits under the message
  const chunks: string[] = [];
  for (let i = 0; i < rtlText.length; i += 4000) chunks.push(rtlText.slice(i, i + 4000));
  for (let i = 0; i < chunks.length; i++) {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: chunks[i],
        ...(keyboard && i === chunks.length - 1
          ? { reply_markup: { inline_keyboard: keyboard } }
          : {}),
      }),
    });
    if (!res.ok) {
      console.error("telegram send failed:", res.status, await res.text());
      return;
    }
  }
}

/**
 * A local photo with a caption and buttons (owner approvals of photo
 * changes show the photo itself). Telegram captions stop at 1024 chars —
 * a longer text goes as its own message, carrying the buttons.
 */
export async function tgSendPhoto(
  chatId: string | number,
  filePath: string,
  caption: string,
  keyboard?: InlineKeyboard,
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  let file: Buffer;
  try {
    file = await readFile(filePath);
  } catch {
    return false;
  }
  const text = forceRtl(caption);
  const fits = text.length <= 1024;
  const form = new FormData();
  form.set("chat_id", String(chatId));
  form.set("photo", new Blob([new Uint8Array(file)]), "photo.jpg");
  if (fits) {
    form.set("caption", text);
    if (keyboard) form.set("reply_markup", JSON.stringify({ inline_keyboard: keyboard }));
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form });
  if (!res.ok) {
    console.error("telegram photo send failed:", res.status, await res.text());
    return false;
  }
  if (!fits) await tgSend(chatId, caption, keyboard);
  return true;
}

/** Push the same message to every configured admin (lead alerts, reminders). */
export async function tgSendToAdmins(
  text: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  const ids = await adminChatIds();
  await Promise.allSettled(ids.map((id) => tgSend(id, text, keyboard)));
}

/** Shows "typing…" in the chat immediately — perceived-latency killer. */
export function tgTyping(chatId: string | number): void {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  fetch(`https://api.telegram.org/bot${token}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
  }).catch(() => {});
}

/** Clears the button's loading spinner and optionally flashes a toast. */
export async function tgAnswerCallback(
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text }),
  }).catch((e) => console.error("answerCallbackQuery failed:", e));
}

/**
 * Downloads a photo the admin sent to the bot and saves it via
 * lib/uploads (served from /media). Returns the public path, or null.
 */
export async function downloadTelegramPhoto(fileId: string): Promise<string | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const info = (await (
      await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`)
    ).json()) as { ok: boolean; result?: { file_path?: string; file_size?: number } };
    const filePath = info.result?.file_path;
    if (!info.ok || !filePath) return null;
    if ((info.result?.file_size ?? 0) > 10 * 1024 * 1024) return null;
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return await saveImage(buffer, "tg", 10 * 1024 * 1024);
  } catch (e) {
    console.error("telegram photo download failed:", e);
    return null;
  }
}

/** Fire-and-forget activity log shown in /admin/telegram. */
export function logTelegram(
  kind: "in" | "out" | "cron",
  text: string,
  chatId?: string | number,
): void {
  repo
    .appendTelegramLog({
      at: new Date().toISOString(),
      kind,
      chatId: chatId === undefined ? undefined : String(chatId),
      text: text.slice(0, 400),
    })
    .catch((e) => console.error("telegram log failed:", e));
}

export interface RecentChat {
  id: string;
  name: string;
  lastText: string;
}

/**
 * Discovery helper for /admin/telegram: who messaged the bot recently.
 * Read-only getUpdates (no offset commit). Returns null on conflict —
 * i.e. while the local poll script or a webhook holds the updates stream.
 */
export async function recentChats(): Promise<RecentChat[] | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return [];
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
      cache: "no-store",
    });
    if (res.status === 409) return null;
    const data = (await res.json()) as {
      ok: boolean;
      result?: {
        message?: {
          text?: string;
          chat?: { id?: number; first_name?: string; last_name?: string; username?: string };
        };
      }[];
    };
    if (!data.ok) return [];
    const byId = new Map<string, RecentChat>();
    for (const update of data.result ?? []) {
      const chat = update.message?.chat;
      if (!chat?.id) continue;
      const name =
        [chat.first_name, chat.last_name].filter(Boolean).join(" ") ||
        chat.username ||
        "ללא שם";
      byId.set(String(chat.id), {
        id: String(chat.id),
        name,
        lastText: (update.message?.text ?? "").slice(0, 40),
      });
    }
    return [...byId.values()];
  } catch (e) {
    console.error("telegram discovery failed:", e);
    return [];
  }
}
