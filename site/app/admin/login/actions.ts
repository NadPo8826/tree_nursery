"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import {
  checkPassword,
  clearPendingLogin,
  createSession,
  destroySession,
  getPendingLogin,
  isTelegramLoginAvailable,
  issueTelegramLoginCode,
  setPendingLogin,
  verifyTelegramLoginCode,
} from "@/lib/auth";
import { findAdminByName, tgSend } from "@/lib/telegram";

/** Login / logout — the only admin actions reachable without a session. */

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
