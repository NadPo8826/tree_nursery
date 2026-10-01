"use client";

/** An on/off switch with a 44px touch area and a visible track. */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="grid h-11 w-14 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-clay-deep"
    >
      <span className={`relative block h-7 w-12 rounded-full transition-colors ${checked ? "bg-leaf" : "bg-line-warm"}`}>
        <span
          className={`absolute top-[3px] size-[22px] rounded-full bg-white shadow transition-all ${checked ? "end-[3px]" : "start-[3px]"}`}
        />
      </span>
    </button>
  );
}

/** A small segmented control (radio group) — kind, availability. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  tone,
}: {
  value: T;
  options: { value: T; labelHe: string }[];
  onChange: (v: T) => void;
  label: string;
  tone?: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-sand p-[3px]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`h-10 flex-1 rounded-full px-2 text-sm ${on ? `font-bold ${tone?.(o.value) ?? "bg-card text-ink shadow-[0_1px_4px_rgba(38,31,18,.15)]"}` : ""}`}
          >
            {o.labelHe}
          </button>
        );
      })}
    </div>
  );
}
