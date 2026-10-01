import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ‹ › « » are "bidi-mirrored" characters: inside right-to-left text the
 * browser draws each one as its mirror image, so as direction icons they
 * point the wrong way on this RTL site. Direction icons must be SVG (or
 * arrows like ← →, which are not mirrored).
 */
function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : tsxFiles(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

describe("RTL direction icons", () => {
  it("no component draws a mirrored glyph (‹ › « ») as a standalone icon", () => {
    const offenders = ["components", "app"]
      .flatMap((d) => tsxFiles(path.join(process.cwd(), d)))
      .filter((file) => />\s*[‹›«»]\s*</.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(process.cwd(), file));
    expect(offenders).toEqual([]);
  });
});
