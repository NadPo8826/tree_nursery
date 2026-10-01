import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ repo: {} }));
const { parseAdminEntries } = await import("@/lib/telegram");

describe("parseAdminEntries", () => {
  it("parses named and bare private-chat ids", () => {
    expect(parseAdminEntries("dan:123456789, 987654321")).toEqual([
      { name: "dan", chatId: "123456789" },
      { name: "", chatId: "987654321" },
    ]);
  });
  it("ignores group/channel chats (negative ids) — every member would get admin", () => {
    expect(parseAdminEntries("team:-1001234567890,-123456789")).toEqual([]);
  });
});
