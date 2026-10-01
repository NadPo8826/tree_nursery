import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalog } from "@/lib/catalog-data";
import { lookupListItems } from "@/lib/list-lookup";
import { createRateLimiter } from "@/lib/rate-limit";

/**
 * Display data for the visitor's request list (names, photos, sizes,
 * public prices) from the slugs their browser holds. Read-only, public
 * data only; hidden or deleted items drop out.
 */
const limited = createRateLimiter({ windowMs: 60_000, max: 30 });

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(ip)) {
    return NextResponse.json({ error: "יותר מדי בקשות — נסו שוב בעוד דקה" }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  const slugs = body && typeof body === "object" ? (body as { slugs?: unknown }).slugs : undefined;
  const items = lookupListItems(slugs, await getPublicCatalog());
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
