import type { Lead, LeadStatus } from "@/lib/db/store";

/**
 * A lead's life after it arrives: which admin tab it belongs to, when it
 * counts as finished, and how long a finished lead keeps the person's
 * details (owner decision 2026-10-02: 24 months after closing — then the
 * name, phone, email and free text are erased; the counts stay for stats).
 */

export type LeadKind = "quote" | "visit" | "callback" | "question" | "pro" | "other";

export function leadKind(lead: Pick<Lead, "isPro" | "channel" | "topic" | "interest">): LeadKind {
  if (lead.isPro) return "pro";
  if (lead.channel === "rfq" || lead.topic === "quote") return "quote";
  switch (lead.topic) {
    case "visit":
    case "callback":
    case "question":
      return lead.topic;
  }
  // legacy leads (before the topic dropdown) carried only interest text
  if (lead.channel === "form" && lead.interest.includes("ביקור")) return "visit";
  return "other";
}

export const LEAD_STATUSES: readonly { key: LeadStatus; labelHe: string }[] = [
  { key: "new", labelHe: "חדש" },
  { key: "contacted", labelHe: "נוצר קשר" },
  { key: "visited", labelHe: "ביקרו" },
  { key: "planted", labelHe: "נטעו" },
  { key: "irrelevant", labelHe: "לא רלוונטי" },
];

export function isLeadStatus(value: unknown): value is LeadStatus {
  return LEAD_STATUSES.some((s) => s.key === value);
}

export const CLOSED_STATUSES: readonly LeadStatus[] = ["planted", "irrelevant"];

export function isClosed(status: LeadStatus): boolean {
  return CLOSED_STATUSES.includes(status);
}

/** A status change: closing stamps closedAt (kept while it stays closed); reopening clears it. */
export function withStatus(lead: Lead, status: LeadStatus, nowIso: string): Lead {
  if (isClosed(status)) return { ...lead, status, closedAt: lead.closedAt ?? nowIso };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { closedAt: _closed, ...open } = lead;
  return { ...open, status };
}

export const LEAD_RETENTION_MONTHS = 24;

/** Finished leads closed before this moment lose their personal details. */
export function retentionCutoff(now: Date, months = LEAD_RETENTION_MONTHS): string {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString();
}

/**
 * The lead without the person: name, phone, email, message, quote texts,
 * visitor-written interest and item names, and the source page's query go;
 * what the stats use (dates, status, kind, channel, catalog items) stays. An interest line the server wrote (a topic label,
 * the quote-request line) is kept — it names no one.
 */
export function anonymizeLead(lead: Lead, nowIso: string): Lead {
  const serverWritten = Boolean(lead.topic) || lead.channel === "rfq";
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { email: _email, ...rest } = lead;
  return {
    ...rest,
    name: "",
    phone: "",
    message: "",
    interest: serverWritten ? lead.interest : "",
    // legacy items carry names the visitor's browser sent; catalog-resolved ones name no one
    items: lead.items.map((i) => (i.legacy ? { itemSlug: i.itemSlug, itemName: "", legacy: true as const } : i)),
    sourcePage: lead.sourcePage.split("?")[0], // a search query may hold what they typed
    ...(lead.quotesSent && { quotesSent: lead.quotesSent.map((q) => ({ ...q, body: "" })) }),
    anonymizedAt: nowIso,
  };
}
