"use client";

import { useTransition } from "react";
import { setLeadStatusAction } from "@/app/admin/leads/actions";
import { LEAD_STATUSES, isClosed } from "@/lib/lead-lifecycle";
import type { LeadStatus } from "@/lib/db/store";

const TONE: Record<LeadStatus, string> = {
  new: "border-clay-deep bg-clay-deep text-white",
  contacted: "border-line-warm bg-card text-ink",
  visited: "border-line-warm bg-card text-ink",
  planted: "border-leaf bg-ok-bg text-leaf-deep",
  irrelevant: "border-line-warm bg-sand text-ink-muted",
};

/** One compact control per lead row: pick a status, it saves right away (and toasts). */
export function StatusSelect({ id, status, name }: { id: string; status: LeadStatus; name: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`סטטוס — ${name || "פנייה"}`}
      defaultValue={status}
      disabled={pending}
      onChange={(e) => {
        const fd = new FormData();
        fd.set("id", id);
        fd.set("status", e.target.value);
        start(async () => {
          await setLeadStatusAction(fd);
          const archived = isClosed(fd.get("status") as LeadStatus) && !isClosed(status);
          window.dispatchEvent(
            new CustomEvent("admin:saved", { detail: archived ? "הפנייה הועברה לארכיון" : "הסטטוס עודכן" }),
          );
        });
      }}
      className={`h-11 w-[104px] shrink-0 cursor-pointer rounded-full border-[1.5px] px-2 text-xs font-semibold disabled:opacity-60 sm:w-auto sm:px-3 sm:text-[13px] ${TONE[status]}`}
    >
      {LEAD_STATUSES.map((s) => (
        <option key={s.key} value={s.key}>
          {s.labelHe}
        </option>
      ))}
    </select>
  );
}
