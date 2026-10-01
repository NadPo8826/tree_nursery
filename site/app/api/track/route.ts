import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { repo } from "@/lib/db";
import { categorySlug, stockCategories, VETERANS_CATEGORY } from "@/lib/catalog";
import { normalizeTrackPath, PageviewBuffer, type KnownPages } from "@/lib/track-paths";

/**
 * First-party pageview beacon. Privacy-light by construction:
 * - no cookies, nothing stored client-side
 * - visitor identity = sha256(ip + user-agent + day + server secret),
 *   so raw IPs are never persisted and hashes can't be linked across days
 * - bots with obvious UAs are skipped; per-IP rate limited
 *
 * Abuse-resistant by construction too: only paths of pages that exist are
 * counted, and hits are buffered in memory and written once a minute — a
 * flood of beacons can neither invent keys nor force a DB write per hit.
 */
const hits = new Map<string, number[]>();

const FLUSH_MS = 60_000;
const buffer = new PageviewBuffer();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    for (const batch of buffer.drain()) {
      try {
        await repo.trackPageviews(batch);
      } catch (e) {
        console.error("track flush failed:", e);
      }
    }
  }, FLUSH_MS);
}

let knownCache: { at: number; pages: KnownPages } | null = null;

async function knownPages(): Promise<KnownPages> {
  if (knownCache && Date.now() - knownCache.at < FLUSH_MS) return knownCache.pages;
  const [trees, guides] = await Promise.all([repo.getTrees(), repo.getGuides()]);
  const categories = stockCategories(trees);
  if (trees.some((t) => t.saleType === "unique")) categories.push(VETERANS_CATEGORY);
  const pages: KnownPages = {
    trees: new Set(trees.map((t) => t.slug)),
    categories: new Set(categories.map(categorySlug)),
    guides: new Set(guides.filter((g) => g.published).map((g) => g.slug)),
  };
  knownCache = { at: Date.now(), pages };
  return pages;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10_000) hits.clear();
  if (recent.length > 60) return new Response(null, { status: 204 });

  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || /bot|crawl|spider|preview|lighthouse|headless/i.test(ua)) {
    return new Response(null, { status: 204 });
  }

  let raw: unknown;
  try {
    raw = ((await req.json()) as { path?: unknown }).path;
  } catch {
    return new Response(null, { status: 204 });
  }
  let path: string | null = null;
  try {
    path = normalizeTrackPath(raw, await knownPages());
  } catch (e) {
    console.error("track: known pages lookup failed:", e);
  }
  if (!path) return new Response(null, { status: 204 });

  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
  }).format(new Date());
  const salt = process.env.ADMIN_SESSION_SECRET ?? process.env.ADMIN_PASSWORD ?? "";
  const visitorHash = createHash("sha256")
    .update(`${ip}|${ua}|${day}|${salt}`)
    .digest("hex")
    .slice(0, 16);

  buffer.add(day, path, visitorHash);
  scheduleFlush();
  return new Response(null, { status: 204 });
}
