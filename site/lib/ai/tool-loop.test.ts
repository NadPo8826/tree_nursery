import { describe, expect, it, vi } from "vitest";
import { guardExecutor } from "@/lib/ai/tool-loop";
import { buildVisitorTools } from "@/lib/ai/visitor-tools";
import { GATED_TOOLS } from "@/lib/approvals";
import { defaultSettings } from "@/lib/db/defaults";

const tool = (name: string) => ({ name, description: "", input_schema: { type: "object" as const, properties: {} } });

describe("guardExecutor", () => {
  it("runs listed tools and refuses anything else without calling the executor", async () => {
    const exec = vi.fn(async () => '{"ok":true}');
    const run = guardExecutor([tool("search_catalog")], exec);
    expect(await run("search_catalog", {})).toBe('{"ok":true}');
    expect(JSON.parse(await run("set_promo", { item: "x", percent: 50 }))).toEqual({ error: "tool not allowed" });
    expect(exec).toHaveBeenCalledTimes(1);
  });
});

describe("the visitor assistant's tools", () => {
  it("are read-only catalog search, nursery info and lead saving — no owner tool", () => {
    const names = buildVisitorTools(defaultSettings).map((t) => t.name);
    expect(names).toEqual(["search_catalog", "get_nursery_info", "save_lead"]);
    for (const gated of GATED_TOOLS) expect(names).not.toContain(gated);
  });
});
