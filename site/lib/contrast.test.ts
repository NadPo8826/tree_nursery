import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The site's first (default-theme) value of each --color-* token. */
function tokens(): Record<string, string> {
  const css = fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8");
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] ??= m[2];
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("AA contrast of the text/background pairs the UI relies on", () => {
  const t = tokens();
  const pairs: [string, string][] = [
    ["clay-ink", "alert-bg"], // admin error banners
    ["leaf-deep", "ok-bg"], // admin success banners, toasts
    ["ink-muted", "cream"], // small muted text
    ["ink-muted", "sand"],
    ["leaf-deep", "cream"],
  ];
  for (const [fg, bg] of pairs) {
    it(`${fg} on ${bg} ≥ 4.5:1`, () => {
      expect(t[fg], fg).toBeDefined();
      expect(t[bg], bg).toBeDefined();
      expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("white on clay-deep (filled buttons) ≥ 4.5:1", () => {
    expect(ratio("#ffffff", t["clay-deep"])).toBeGreaterThanOrEqual(4.5);
  });
});
