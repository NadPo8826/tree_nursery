import { randomBytes } from "crypto";

/**
 * Owner approval gate for the Telegram secretary's write actions.
 *
 * The model can only STAGE a catalog change or an outgoing email; it runs
 * when the owner taps ✅ on the preview message. That makes the owner's tap
 * — not the model's judgement or prompt wording — the control, so text a
 * website visitor typed into a lead can't make the bot change the site.
 *
 * Pending actions are single-use, expire, and are bound to the chat that
 * staged them. They live in memory (a single long-running server): a
 * restart simply drops unapproved actions, and the owner asks again.
 */

export const GATED_TOOLS = [
  "update_item",
  "set_promo",
  "set_star",
  "create_item",
  "set_item_photo",
  "send_quote_email",
] as const;
export type GatedTool = (typeof GATED_TOOLS)[number];

export function isGatedTool(name: string): name is GatedTool {
  return (GATED_TOOLS as readonly string[]).includes(name);
}

export interface PendingAction {
  id: string;
  chatId: string;
  tool: GatedTool;
  input: Record<string, unknown>;
  summaryHe: string;
  expiresAt: number;
}

export const APPROVAL_TTL_MS = 30 * 60_000;

// survives dev hot-reloads, which re-evaluate this module
const g = globalThis as typeof globalThis & { __pendingApprovals?: Map<string, PendingAction> };
const pending: Map<string, PendingAction> = (g.__pendingApprovals ??= new Map());

function prune(now: number): void {
  for (const [id, a] of pending) if (a.expiresAt < now) pending.delete(id);
}

export function stagePending(
  chatId: string,
  tool: GatedTool,
  input: Record<string, unknown>,
  summaryHe: string,
  now = Date.now(),
): PendingAction {
  prune(now);
  const action: PendingAction = {
    id: randomBytes(8).toString("hex"),
    chatId,
    tool,
    input,
    summaryHe,
    expiresAt: now + APPROVAL_TTL_MS,
  };
  pending.set(action.id, action);
  return action;
}

export type TakeResult =
  | { ok: true; action: PendingAction }
  | { ok: false; reason: "missing" | "expired" | "wrong_chat" };

/** Consumes the action if `chatId` staged it and it hasn't expired. */
export function takePending(id: string, chatId: string, now = Date.now()): TakeResult {
  const action = /^[0-9a-f]{16}$/.test(id) ? pending.get(id) : undefined;
  if (!action) return { ok: false, reason: "missing" };
  if (action.expiresAt < now) {
    pending.delete(id);
    return { ok: false, reason: "expired" };
  }
  if (action.chatId !== chatId) return { ok: false, reason: "wrong_chat" };
  pending.delete(id);
  return { ok: true, action };
}

/**
 * Whether this chat already has a catalog change waiting for an item: a
 * second plan for the same item would carry the same rev and be refused
 * after the first ✅ — so the secretary asks to combine or wait instead.
 */
export function hasPendingFor(chatId: string, slug: string, now = Date.now()): boolean {
  prune(now);
  for (const a of pending.values()) {
    if (a.chatId !== chatId) continue;
    const target = (a.input.slug ?? (a.input.item as { slug?: unknown } | undefined)?.slug) as unknown;
    if (target === slug) return true;
  }
  return false;
}

/** Test helper. */
export function clearPending(): void {
  pending.clear();
}
