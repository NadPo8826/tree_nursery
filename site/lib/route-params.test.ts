import { describe, expect, it } from "vitest";
import { catalogMetadata, decodeParam, isUndecodablePath } from "@/lib/route-params";

describe("decodeParam", () => {
  it("decodes Hebrew slugs and rejects malformed escapes", () => {
    expect(decodeParam(encodeURIComponent("עצי-זית"))).toBe("עצי-זית");
    expect(decodeParam("%E0%A4%A")).toBeNull();
  });
});

describe("catalogMetadata", () => {
  it("noindexes search/filter pages with a canonical bare path and keeps q out of the title", () => {
    const md = catalogMetadata({ q: "סוד", filters: ["sale"] }, "/catalog", { title: "קטלוג" });
    expect(md.robots).toEqual({ index: false, follow: true });
    expect(md.alternates?.canonical).toBe("/catalog");
    expect(JSON.stringify(md)).not.toContain("סוד");
    expect(catalogMetadata({ q: "", filters: [] }, "/catalog", { title: "קטלוג" }).robots).toBeUndefined();
  });
});

describe("isUndecodablePath", () => {
  it("flags paths whose decoded form still holds a % (Next would 500 decoding them again)", () => {
    expect(isUndecodablePath("/tree/%25")).toBe(true);
    expect(isUndecodablePath("/catalog/%25E0")).toBe(true);
    expect(isUndecodablePath("/catalog/%E0%A4%A")).toBe(true);
    expect(isUndecodablePath(`/catalog/${encodeURIComponent("עצי-זית")}`)).toBe(false);
    expect(isUndecodablePath("/tree/kermes-oak")).toBe(false);
  });
});
