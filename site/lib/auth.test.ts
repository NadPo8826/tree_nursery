import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock("@/lib/telegram", () => ({ adminEntries: vi.fn(async () => []) }));

const { isConfigured, issueTelegramLoginCode, verifyTelegramLoginCode } = await import("@/lib/auth");

describe("session secret", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("requires a dedicated secret of at least 32 characters", () => {
    vi.stubEnv("ADMIN_PASSWORD", "1234");
    vi.stubEnv("ADMIN_SESSION_SECRET", "");
    expect(isConfigured()).toBe(false);
    vi.stubEnv("ADMIN_SESSION_SECRET", "short");
    expect(isConfigured()).toBe(false);
    vi.stubEnv("ADMIN_SESSION_SECRET", "x".repeat(32));
    expect(isConfigured()).toBe(true);
  });
});

describe("Telegram login codes", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_SESSION_SECRET", "s".repeat(40));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T10:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("issues a single-use 6-digit code", () => {
    const code = issueTelegramLoginCode("Dana");
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTelegramLoginCode("dana", code!)).toBe(true);
    expect(verifyTelegramLoginCode("dana", code!)).toBe(false);
  });

  it("refuses a resend within a minute of the last code", () => {
    expect(issueTelegramLoginCode("noa")).not.toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(issueTelegramLoginCode("noa")).toBeNull();
    vi.advanceTimersByTime(31_000);
    expect(issueTelegramLoginCode("noa")).not.toBeNull();
  });

  it("does not reset wrong-code attempts on resend", () => {
    issueTelegramLoginCode("avi");
    for (let i = 0; i < 4; i++) expect(verifyTelegramLoginCode("avi", "000000")).toBe(false);
    vi.advanceTimersByTime(61_000);
    const fresh = issueTelegramLoginCode("avi");
    // one attempt left from the shared budget of 5
    expect(verifyTelegramLoginCode("avi", "000000")).toBe(false);
    expect(verifyTelegramLoginCode("avi", fresh!)).toBe(false);
  });

  it("caps codes per user at 5 per 15 minutes", () => {
    for (let i = 0; i < 5; i++) {
      expect(issueTelegramLoginCode("eli")).not.toBeNull();
      vi.advanceTimersByTime(61_000);
    }
    expect(issueTelegramLoginCode("eli")).toBeNull();
    vi.advanceTimersByTime(15 * 60_000);
    expect(issueTelegramLoginCode("eli")).not.toBeNull();
  });
});
