import { describe, expect, it } from "vitest";
import { siteMetadata, siteUrl } from "@/lib/seo";

describe("siteMetadata", () => {
  it("sets metadataBase so canonical and og:image URLs are absolute on the real domain", () => {
    expect(String(siteMetadata().metadataBase)).toBe(new URL(siteUrl()).href);
  });
});
