import Link from "next/link";
import { repo } from "@/lib/db";
import type { Lead } from "@/lib/db";
import { requireAdminPage } from "@/lib/admin-guard";
import { SaveButton } from "@/components/admin/SaveButton";
import { StatusSelect } from "@/components/admin/leads/StatusSelect";
import { deleteLeadAction } from "./actions";
import { formatLeadItem } from "@/lib/lead-items";
import { LEAD_RETENTION_MONTHS, leadKind, type LeadKind } from "@/lib/lead-lifecycle";

const PAGE_SIZE = 30;

const channelLabels: Record<string, string> = {
  form: "טופס",
  rfq: "רשימת הצעת מחיר",
  ai_chat: "צ'אט",
  whatsapp_click: "וואטסאפ",
  manual: "ידני / טלפון",
};

type Tab = "all" | LeadKind | "archive";

const kindLabels: Record<LeadKind, string> = {
  callback: "יצירת קשר",
  visit: "תיאום ביקור",
  quote: "הצעת מחיר",
  question: "שאלה",
  pro: "איש מקצוע",
  other: "אחר",
};

const tabs: { key: Tab; label: string }[] = [
  { key: "all", label: "הכול" },
  { key: "callback", label: "יצירת קשר" },
  { key: "visit", label: "תיאום ביקור" },
  { key: "quote", label: "הצעות מחיר" },
  { key: "question", label: "שאלות" },
  { key: "pro", label: "אנשי מקצוע" },
  { key: "other", label: "אחר" },
  { key: "archive", label: "ארכיון" },
];

const when = (iso: string) =>
  new Date(iso).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" });

/** The one line under the name: what the lead is about, at a glance. */
function gist(lead: Lead): string {
  if (lead.items.length > 0) {
    const first = lead.items[0].itemName;
    return lead.items.length === 1 ? first : `${first} ועוד ${lead.items.length - 1}`;
  }
  return lead.interest || lead.message;
}

function LeadRow({ lead }: { lead: Lead }) {
  const anonymized = Boolean(lead.anonymizedAt);
  return (
    <li
      className={`flex items-start gap-2 rounded-[14px_14px_32px_14px] border-[1.5px] bg-card py-1.5 pe-2 ps-3 ${
        lead.status === "new" ? "border-clay-deep" : "border-line-sand"
      }`}
    >
      <details className="group min-w-0 flex-1">
        <summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center gap-0.5 rounded-lg py-1 [&::-webkit-details-marker]:hidden">
          <span className="flex items-baseline gap-2">
            <b className={`truncate ${anonymized ? "font-normal italic text-ink-muted" : ""}`}>
              {anonymized ? "פרטים נמחקו" : lead.name}
            </b>
            {!anonymized && (
              <span dir="ltr" className="hidden shrink-0 text-[13px] text-ink-soft tabular-nums sm:inline">
                {lead.phone}
              </span>
            )}
            <span className="ms-auto shrink-0 text-xs text-ink-muted tabular-nums">{when(lead.createdAt)}</span>
          </span>
          <span className="flex gap-1.5 text-xs text-ink-muted">
            <span className="shrink-0">
              {kindLabels[leadKind(lead)]} · {channelLabels[lead.channel] ?? lead.channel}
            </span>
            {gist(lead) && <span className="truncate">· {gist(lead)}</span>}
            <span aria-hidden className="ms-auto shrink-0 text-clay-deep transition-transform group-open:rotate-180">
              ▾
            </span>
          </span>
        </summary>
        <div className="mb-1.5 mt-1 space-y-2 border-t border-line-sand pt-2.5 text-sm">
          {!anonymized && (
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              <a href={`tel:${lead.phone}`} className="flex min-h-11 items-center gap-1.5 font-semibold text-clay-deep">
                חיוג
                <span dir="ltr" className="tabular-nums">
                  {lead.phone}
                </span>
              </a>
              {lead.email && (
                <a href={`mailto:${lead.email}`} dir="ltr" className="flex min-h-11 items-center text-clay-deep">
                  {lead.email}
                </a>
              )}
            </p>
          )}
          {lead.interest && <p>{lead.interest}</p>}
          {lead.items.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {lead.items.map((item, n) => (
                <li key={`${item.itemSlug}-${n}`} className="rounded-full bg-sand px-2.5 py-1">
                  {formatLeadItem(item)}
                </li>
              ))}
            </ul>
          )}
          {lead.message && <p className="whitespace-pre-wrap text-ink-soft">{lead.message}</p>}
          {(lead.quotesSent?.length ?? 0) > 0 && (
            <details className="rounded-xl border border-line-sand bg-cream/60">
              <summary className="flex min-h-11 cursor-pointer items-center px-3 text-[13px] font-semibold text-clay-deep">
                הצעות מחיר שנשלחו ({lead.quotesSent!.length})
              </summary>
              <div className="space-y-3 border-t border-line-sand px-3 py-2.5">
                {lead.quotesSent!.map((q, i) => (
                  <div key={i}>
                    <p className="text-xs text-ink-muted">
                      {when(q.at)} · {q.via === "email" ? "נשלחה במייל ללקוח" : "נמסרה אליכם בטלגרם (לשליחה ידנית)"}
                    </p>
                    {q.body && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-card p-2.5 text-[13px]">{q.body}</p>}
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
            {lead.sourcePage && (
              <span>
                מקור: <bdi dir="ltr">{lead.sourcePage}</bdi>
              </span>
            )}
            {lead.closedAt && <span>נסגרה {when(lead.closedAt)}</span>}
            {/* two-step delete: the summary reveals the real (red) button,
                so one stray tap can never erase a customer */}
            <details className="ms-auto">
              <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center px-3 text-xs text-ink-muted hover:text-red-700">
                מחיקה
              </summary>
              <form action={deleteLeadAction} className="text-end">
                <input type="hidden" name="id" value={lead.id} />
                <SaveButton
                  toast="הפנייה נמחקה"
                  className="min-h-11 rounded-full border border-red-700 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-700 hover:text-white"
                >
                  אישור מחיקה סופית
                </SaveButton>
              </form>
            </details>
          </div>
        </div>
      </details>
      {/* keyed by status so the control resets to the saved value; the row (and its open details) stays */}
      <StatusSelect key={lead.status} id={lead.id} status={lead.status} name={anonymized ? "" : lead.name} />
    </li>
  );
}

/**
 * Leads, densest first: one compact row each (tap for details), a status
 * control per row, tabs by kind, finished leads in the archive, 30 per page
 * straight from the database.
 */
export default async function AdminLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const active: Tab = tabs.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "all";
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const [counts, { leads, page: shownPage, pages }] = await Promise.all([
    repo.leadCounts(),
    repo.listLeadsPage({
      view: active === "archive" ? "archive" : "active",
      ...(active !== "all" && active !== "archive" && { kind: active }),
      page,
      pageSize: PAGE_SIZE,
    }),
  ]);
  const count = (t: Tab) => (t === "archive" ? counts.archive : counts.active[t]);
  const href = (t: Tab, p = 1) => {
    const q = new URLSearchParams();
    if (t !== "all") q.set("tab", t);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/admin/leads?${s}` : "/admin/leads";
  };

  return (
    <div>
      <h1 className="font-display text-3xl">פניות</h1>

      <nav aria-label="סוגי פניות" className="no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={href(t.key)}
            aria-current={active === t.key ? "page" : undefined}
            className={`flex h-11 shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-[13px] transition-colors ${
              active === t.key ? "border-soil bg-soil text-cream" : "border-line-warm bg-card hover:border-clay-deep"
            } ${t.key === "archive" ? "ms-auto" : ""}`}
          >
            {t.label}
            <span className="ms-1.5 text-xs opacity-75 tabular-nums">{count(t.key)}</span>
          </Link>
        ))}
      </nav>

      {active === "archive" && (
        <p className="mt-3 text-[13px] text-ink-muted">
          פניות שסומנו „נטעו” או „לא רלוונטי”. {LEAD_RETENTION_MONTHS} חודשים אחרי הסגירה נמחקים מהן אוטומטית השם, הטלפון,
          המייל והטקסט — המספרים לסטטיסטיקה נשמרים (ומהגיבויים היומיים הם נעלמים תוך שבועיים נוספים). שינוי סטטוס מחזיר פנייה לרשימה הפעילה.
        </p>
      )}

      {leads.length === 0 ? (
        <p className="mt-6 text-sm text-ink-muted">
          {active === "archive"
            ? "הארכיון ריק."
            : "אין פניות פתוחות כאן. פנייה חדשה תופיע כאן — ותקבלו התראה במייל/טלגרם (אם הוגדרו)."}
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {leads.map((lead) => (
            <LeadRow key={lead.id} lead={lead} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="עמודים" className="mt-5 flex items-center justify-between text-sm">
          {shownPage > 1 ? (
            <Link href={href(active, shownPage - 1)} className="flex min-h-11 items-center font-semibold text-clay-deep">
              → הקודמות
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-muted tabular-nums">
            עמוד {shownPage} מתוך {pages}
          </span>
          {shownPage < pages ? (
            <Link href={href(active, shownPage + 1)} className="flex min-h-11 items-center font-semibold text-clay-deep">
              הבאות ←
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
