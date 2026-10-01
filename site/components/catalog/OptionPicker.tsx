"use client";

import { formatIls } from "@/lib/format";
import type { PublicOption } from "@/lib/public-catalog";

/** Size choice as radio cards (real radios underneath, so arrow keys and screen readers work). */
export function OptionPicker({
  options,
  value,
  onChange,
  name,
}: {
  options: PublicOption[];
  value: string;
  onChange: (id: string) => void;
  name: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-base font-bold">בחרו גודל</legend>
      <div className="flex flex-col gap-2">
        {options.map((o) => {
          const selected = o.id === value;
          return (
            <label
              key={o.id}
              className={`flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-[16px_16px_44px_16px] px-4 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-clay-deep ${
                selected ? "border-2 border-clay-deep bg-card" : "border-[1.5px] border-line-warm hover:border-clay-deep"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={o.id}
                checked={selected}
                onChange={() => onChange(o.id)}
                className="sr-only"
              />
              <span className="flex flex-col">
                <b className="text-[15px]">{o.labelHe || "גודל יחיד"}</b>
                {o.specHe && <span className="text-[13px] text-ink-muted">{o.specHe}</span>}
              </span>
              {o.price !== null && (
                <span className="shrink-0 text-end tabular-nums">
                  <b className={`block text-base ${selected ? "text-clay-deep" : ""}`}>{formatIls(o.price)}</b>
                  {o.was !== null && (
                    <s className="text-xs text-ink-muted">
                      <span className="sr-only">במקום </span>
                      {formatIls(o.was)}
                    </s>
                  )}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
