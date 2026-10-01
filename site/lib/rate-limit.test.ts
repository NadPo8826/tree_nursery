import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

describe("createRateLimiter", () => {
  it("allows max hits per window per key, then limits until the window passes", () => {
    const limited = createRateLimiter({ windowMs: 1000, max: 2 });
    expect([limited("a", 0), limited("a", 10), limited("a", 20)]).toEqual([false, false, true]);
    expect(limited("b", 20)).toBe(false); // other visitors unaffected
    expect(limited("a", 1500)).toBe(false); // window passed
  });
});
