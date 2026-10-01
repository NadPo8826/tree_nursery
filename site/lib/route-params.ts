import type { Metadata } from "next";
import { isFiltered, type CatalogQuery } from "@/lib/public-catalog";

/** A dynamic route segment, decoded; null when the escape is malformed (→ 404, never 500). */
export function decodeParam(raw: string): string | null {
  try {
    return decodeURIComponent(raw).normalize("NFC");
  } catch {
    return null;
  }
}

/**
 * Search/filter views are thin duplicates of the bare page: noindex,
 * canonical to the bare path, and the visitor's query never reaches the
 * title or description (spec §4).
 */
export function catalogMetadata(query: CatalogQuery, canonical: string, base: Metadata): Metadata {
  if (!isFiltered(query)) return { ...base, alternates: { canonical } };
  return { ...base, robots: { index: false, follow: true }, alternates: { canonical } };
}


export { isUndecodablePath } from "@/lib/slugs";
