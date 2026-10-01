/**
 * Fixed-window-ish in-memory limiter for public endpoints: at most `max`
 * hits per `windowMs` per key (the client IP). Returns true when the hit
 * should be refused. Per process — enough for one small server.
 */
export function createRateLimiter({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();
  return (key: string, now: number = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) hits.clear(); // memory backstop
    return recent.length > max;
  };
}
