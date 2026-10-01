import { randomUUID } from "crypto";
import { repo } from "@/lib/db";
import type { Lead } from "@/lib/db";
import { notifyNewLead } from "@/lib/notify";

/**
 * The visitor-facing AI representative — channel-agnostic core.
 * Used by the web chat widget today; the Telegram/WhatsApp customer bots
 * become thin adapters over this same function.
 *
 * Data access is read-only by design: the only writing tool is the
 * insert-only save_lead. No update/delete surface exists here, so a
 * prompt-injected conversation cannot modify catalog data.
 */

import {
  DEFAULT_AI_MODEL,
  DEFAULT_AI_PROVIDER,
  isValidAiChoice,
  providerKeyConfigured,
  type AiProvider,
} from "@/lib/ai-models";
import { DEFAULT_VISITOR_SYSTEM, effectivePrompt, fillPlaceholders } from "@/lib/ai-prompts";
import type { Settings } from "@/lib/db";
import { israelToday } from "@/lib/catalog";
import { searchForVisitor } from "@/lib/ai/catalog-tools";
import { runToolLoop } from "@/lib/ai/tool-loop";
import { buildVisitorTools } from "@/lib/ai/visitor-tools";

const MAX_TOOL_ROUNDS = 5;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}


/**
 * System prompt = the admin-editable template (default in lib/ai-prompts.ts)
 * with contact placeholders filled, plus the owner-written info block.
 */
function buildSystemPrompt(settings: Settings): string {
  const base = fillPlaceholders(
    effectivePrompt(settings.aiPrompts.visitorSystem, DEFAULT_VISITOR_SYSTEM),
    {
      siteName: settings.siteName,
      phone: settings.phone,
      proPhone: settings.proPhone,
    },
  );
  const infoBlock = settings.aiInfoHe.trim()
    ? `\n\n## מידע על המשתלה (נכתב על ידי הבעלים — זה כל מה שמותר לך לומר על המשתלה עצמה)\n${settings.aiInfoHe.trim()}`
    : "";
  return base + infoBlock;
}

async function runTool(
  name: string,
  input: Record<string, unknown>,
  sourcePage: string,
): Promise<{ result: string; leadSaved: boolean }> {
  if (name === "search_catalog") {
    const [items, categories, settings] = await Promise.all([
      repo.getItems(),
      repo.getCategories(),
      repo.getSettings(),
    ]);
    const kind = input.kind === "tree" || input.kind === "product" ? input.kind : undefined;
    return {
      result: searchForVisitor(
        items,
        categories,
        settings,
        israelToday(),
        String(input.query ?? ""),
        kind,
        Number(input.max_height_m) || undefined,
      ),
      leadSaved: false,
    };
  }

  if (name === "get_nursery_info") {
    const settings = await repo.getSettings();
    return {
      result: JSON.stringify({
        name: settings.siteName,
        hours: settings.hoursHe,
        phone: settings.phone,
        pro_phone: settings.proPhone,
        address:
          settings.addressHe ||
          "כתובת לא הוגדרה — הפנה לטלפון לתיאום הגעה",
        navigation:
          settings.addressHe || settings.navCoords
            ? "כפתורי ניווט Waze / Google Maps נמצאים בעמוד יצירת הקשר באתר"
            : undefined,
        info:
          settings.aiInfoHe.trim() ||
          "אין מידע נוסף מהבעלים — הפנה את השאלה לטלפון, אל תמציא.",
      }),
      leadSaved: false,
    };
  }

  if (name === "save_lead") {
    const email = String(input.email ?? "").trim().slice(0, 120);
    const lead: Lead = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      name: String(input.name ?? "").slice(0, 80),
      phone: String(input.phone ?? "").slice(0, 20),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : undefined,
      message: String(input.summary ?? "").slice(0, 1000),
      interest: String(input.interest ?? "").slice(0, 200),
      items: [],
      channel: "ai_chat",
      sourcePage,
      isPro: false,
      status: "new",
    };
    if (lead.name.length < 2 || lead.phone.length < 8) {
      return {
        result: JSON.stringify({ ok: false, error: "שם או טלפון חסרים/קצרים מדי — בקש שוב בנימוס" }),
        leadSaved: false,
      };
    }
    await repo.addLead(lead);
    notifyNewLead(lead).catch((e) => console.error("notify failed:", e));
    return { result: JSON.stringify({ ok: true }), leadSaved: true };
  }

  return { result: JSON.stringify({ error: "unknown tool" }), leadSaved: false };
}

export interface AssistantStreamCallbacks {
  /** A chunk of the visible reply, in order. */
  onDelta?: (text: string) => void;
  /** Streamed text turned out to be a tool preamble — discard what was shown. */
  onReset?: () => void;
}

export interface AssistantResult {
  reply: string;
  leadSaved: boolean;
  provider: AiProvider;
  model: string;
}

/** The engine the owner picked in /admin/settings, if its key is configured. */
function resolveEngine(settings: Settings): { provider: AiProvider; model: string } {
  const provider = settings.aiProvider;
  const model = settings.aiModel;
  if (isValidAiChoice(provider, model) && providerKeyConfigured(provider)) {
    return { provider, model };
  }
  // fall back to whichever provider actually has a key
  if (providerKeyConfigured(DEFAULT_AI_PROVIDER)) {
    return { provider: DEFAULT_AI_PROVIDER, model: DEFAULT_AI_MODEL };
  }
  return { provider: "gemini", model: "gemini-flash-latest" };
}

export async function runVisitorAssistant(
  history: ChatTurn[],
  sourcePage = "/chat",
  callbacks: AssistantStreamCallbacks = {},
): Promise<AssistantResult> {
  const settings = await repo.getSettings();
  const { provider, model } = resolveEngine(settings);
  // lead saving is observed through the executor closure
  let leadSaved = false;
  const reply = await runToolLoop({
    provider,
    model,
    system: buildSystemPrompt(settings),
    tools: buildVisitorTools(settings),
    history,
    exec: async (name, input) => {
      const { result, leadSaved: saved } = await runTool(name, input, sourcePage);
      if (saved) leadSaved = true;
      return result;
    },
    maxRounds: MAX_TOOL_ROUNDS,
    maxTokens: 800,
    stream: callbacks,
    errorReply: "סליחה, משהו הסתבך אצלי. אפשר פשוט להתקשר אלינו — נשמח לעזור!",
    emptyReply: "סליחה, לא הצלחתי לנסח תשובה. אפשר לנסות שוב?",
    refusalReply: "מצטער, אני לא יכול לעזור בזה. אשמח לענות על כל שאלה על המשתלה והעצים שלנו 🌳",
  });
  return { reply, leadSaved, provider, model };
}
