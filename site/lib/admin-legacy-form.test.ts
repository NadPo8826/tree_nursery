import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("legacy admin tree form (until phase 4 replaces it)", () => {
  it("no longer offers the per-tree hidden price, which would erase the stored price", () => {
    const page = fs.readFileSync(path.join(process.cwd(), "app/admin/trees/page.tsx"), "utf8");
    expect(page).not.toMatch(/<option value="hidden">/);
  });
});
