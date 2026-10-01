import { NextRequest, NextResponse } from "next/server";
import { getPublicCatalog } from "@/lib/catalog-data";
import { lookupListItems } from "@/lib/list-lookup";

/**
 * Display data for the visitor's request list (names, photos, sizes,
 * public prices) from the slugs their browser holds. Read-only, public
 * data only; hidden or deleted items drop out.
 */
export async function POST(req: NextRequest) {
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
