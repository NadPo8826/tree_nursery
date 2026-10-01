import { describe, expect, it } from "vitest";
import {
  MAX_PATHS_PER_DAY,
  mergePageviews,
  normalizeTrackPath,
  PageviewBuffer,
  type KnownPages,
} from "@/lib/track-paths";

const known: KnownPages = {
  trees: new Set(["carob", "ancient-olive-214"]),
  products: new Set(["drip-kit"]),
  categories: new Set(["עצי-צל", "דיירים-ותיקים"]),
  guides: new Set(["how-to-choose"]),
};

describe("normalizeTrackPath", () => {
  it("accepts the site's fixed pages", () => {
    for (const p of ["/", "/catalog", "/projects", "/visit", "/pro", "/accessibility"]) {
      expect(normalizeTrackPath(p, known)).toBe(p);
    }
  });
  it("accepts existing tree, category and guide pages", () => {
    expect(normalizeTrackPath("/tree/carob", known)).toBe("/tree/carob");
    expect(normalizeTrackPath("/product/drip-kit", known)).toBe("/product/drip-kit");
    expect(normalizeTrackPath("/product/carob", known)).toBeNull(); // a tree, not a product
    expect(normalizeTrackPath("/sales", known)).toBeNull(); // redirects to /catalog?f=sale
    expect(normalizeTrackPath("/guides/how-to-choose", known)).toBe("/guides/how-to-choose");
  });
  it("decodes percent-encoded Hebrew category paths", () => {
    const encoded = `/catalog/${encodeURIComponent("עצי-צל")}`;
    expect(normalizeTrackPath(encoded, known)).toBe("/catalog/עצי-צל");
  });
  it("drops query strings, hashes and trailing slashes", () => {
    expect(normalizeTrackPath("/tree/carob/?utm=x#top", known)).toBe("/tree/carob");
  });
  it("rejects anything that isn't a real page", () => {
    for (const p of [
      "/tree/no-such-tree",
      "/catalog/made-up",
      "/random-" + "x".repeat(50),
      "/admin",
      "/api/track",
      "/tree/carob/extra",
      "%E0%A4%A",
      "",
      42,
      null,
    ]) {
      expect(normalizeTrackPath(p, known)).toBeNull();
    }
  });
});

describe("PageviewBuffer", () => {
  it("aggregates counts and unique visitors per day, then empties on drain", () => {
    const b = new PageviewBuffer();
    b.add("2026-10-01", "/", "v1");
    b.add("2026-10-01", "/", "v2");
    b.add("2026-10-01", "/catalog", "v1");
    b.add("2026-10-02", "/", "v3");
    expect(b.drain()).toEqual([
      { day: "2026-10-01", paths: { "/": 2, "/catalog": 1 }, visitors: ["v1", "v2"] },
      { day: "2026-10-02", paths: { "/": 1 }, visitors: ["v3"] },
    ]);
    expect(b.drain()).toEqual([]);
  });
});

describe("mergePageviews", () => {
  it("adds counts, de-duplicates visitors, and caps distinct paths per day", () => {
    const entry = { paths: { "/": 3 } as Record<string, number>, visitors: ["v1"] };
    mergePageviews(entry, { day: "d", paths: { "/": 2, "/catalog": 1 }, visitors: ["v1", "v2"] });
    expect(entry).toEqual({ paths: { "/": 5, "/catalog": 1 }, visitors: ["v1", "v2"] });

    const full = { paths: {} as Record<string, number>, visitors: [] as string[] };
    for (let i = 0; i < MAX_PATHS_PER_DAY; i++) full.paths[`/p${i}`] = 1;
    mergePageviews(full, { day: "d", paths: { "/new": 1, "/p0": 1 }, visitors: [] });
    expect(full.paths["/new"]).toBeUndefined();
    expect(full.paths["/p0"]).toBe(2);
  });
});
