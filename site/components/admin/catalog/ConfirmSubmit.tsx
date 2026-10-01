"use client";

import { useState } from "react";

/**
 * A destructive submit in two taps: the first arms it ("למחוק סופית?"),
 * the second submits with confirm=yes. The server refuses without it.
 */
export function ConfirmSubmit({ label, confirmLabel }: { label: string; confirmLabel: string }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button type="button" onClick={() => setArmed(true)} className="min-h-11 px-1 text-sm text-clay-deep underline-offset-4 hover:underline">
        {label}
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <button
        type="submit"
        name="confirm"
        value="yes"
        autoFocus
        className="min-h-11 rounded-full bg-clay-deep px-4 text-sm font-bold text-white"
      >
        {confirmLabel}
      </button>
      <button type="button" onClick={() => setArmed(false)} className="min-h-11 px-3 text-sm">
        ביטול
      </button>
    </span>
  );
}
