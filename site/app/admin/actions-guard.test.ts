import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), isAuthenticated: async () => false, isConfigured: () => true }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const writes = vi.fn();
vi.mock("@/lib/db", () => ({ repo: new Proxy({}, { get: () => (...a: unknown[]) => { writes(...a); return Promise.resolve(undefined); } }) }));

const modules = {
  leads: () => import("@/app/admin/leads/actions"),
  content: () => import("@/app/admin/content/actions"),
  settings: () => import("@/app/admin/settings/actions"),
  catalog: () => import("@/app/admin/catalog/actions"),
  trees: () => import("@/app/admin/trees/actions"), // legacy page — removed in Task 6
};

beforeEach(() => writes.mockClear());

describe("admin actions without a session", () => {
  for (const [name, load] of Object.entries(modules)) {
    it(`${name}: every export is an action that redirects to login before touching data`, async () => {
      const mod = await load();
      const exports = Object.entries(mod);
      expect(exports.length).toBeGreaterThan(0);
      for (const [fn, action] of exports) {
        expect(typeof action, fn).toBe("function");
        await expect((action as (...a: unknown[]) => Promise<unknown>)(new FormData(), new FormData()), fn).rejects.toThrow(/REDIRECT \/admin\/login/);
      }
      expect(writes).not.toHaveBeenCalled();
    });
  }
});
