"use client";

import { useState } from "react";

/**
 * Quantity stepper: −/+ buttons (44px touch targets) around a numeric field.
 * The field keeps the raw text while typing — clearing it and typing "5"
 * gives 5, not 15 — and only valid numbers reach `onChange`; it re-syncs
 * to the committed value on blur.
 */
export function QuantityInput({
  value,
  onChange,
  min = 1,
  max = 999,
  label = "כמות",
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (n: number) => onChange(Math.max(min, Math.min(max, n)));
  // steppers drop any half-typed text: on iOS a button tap doesn't always
  // blur the field, so the draft would otherwise mask the new value
  const stepBy = (delta: number) => {
    setDraft(null);
    commit(value + delta);
  };
  const step =
    "grid size-11 shrink-0 place-items-center rounded-full text-lg font-semibold text-clay-deep transition-colors hover:bg-sand disabled:opacity-35 disabled:hover:bg-transparent";

  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center rounded-full border-[1.5px] border-line-warm bg-card"
    >
      {/* RTL: first child sits on the right, so "+" reads first */}
      <button
        type="button"
        aria-label="הוספת יחידה"
        disabled={value >= max}
        onClick={() => stepBy(1)}
        className={step}
      >
        +
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, String(max).length);
          setDraft(digits);
          if (digits) commit(Number(digits));
        }}
        onBlur={() => setDraft(null)}
        className="h-11 w-10 bg-transparent text-center text-sm tabular-nums outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-clay"
      />
      <button
        type="button"
        aria-label="הפחתת יחידה"
        disabled={value <= min}
        onClick={() => stepBy(-1)}
        className={step}
      >
        −
      </button>
    </div>
  );
}
