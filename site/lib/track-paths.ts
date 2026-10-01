/**
 * Page-view tracking input rules. The beacon endpoint is public, so a path
 * is counted only if it is a page that actually exists — otherwise anyone
 * could fill the analytics store with arbitrary keys.
 */

const STATIC_PATHS = new Set([
  "/",
  "/catalog",
  "/projects",
  "/process",
  "/about",
  "/guides",
  "/visit",
  "/pro",
  "/accessibility",
]);

/** Slugs of the pages that exist right now (category slugs decoded). */
export interface KnownPages {
  trees: Set<string>;
  products: Set<string>;
  categories: Set<string>;
  guides: Set<string>;
}

/** The canonical path to count, or null when it isn't a real page. */
export function normalizeTrackPath(raw: unknown, known: KnownPages): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.length > 300) return null;
  let path = raw.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (STATIC_PATHS.has(path)) return path;
  const m = /^\/(tree|product|catalog|guides)\/([^/]+)$/.exec(path);
  if (!m) return null;
  const pools = { tree: known.trees, product: known.products, catalog: known.categories, guides: known.guides };
  const pool = pools[m[1] as keyof typeof pools];
  return pool.has(m[2]) ? path : null;
}

export interface PageviewBatch {
  day: string;
  paths: Record<string, number>;
  visitors: string[];
}

/** Max distinct paths kept per day — a backstop on top of the allowlist. */
export const MAX_PATHS_PER_DAY = 300;
/** Max distinct visitor hashes kept per day. */
export const MAX_VISITORS_PER_DAY = 5000;

/** Merges a batch into a stored day entry (mutates and returns it). */
export function mergePageviews(
  entry: { paths: Record<string, number>; visitors: string[] },
  batch: PageviewBatch,
): { paths: Record<string, number>; visitors: string[] } {
  for (const [path, count] of Object.entries(batch.paths)) {
    if (path in entry.paths) entry.paths[path] += count;
    else if (Object.keys(entry.paths).length < MAX_PATHS_PER_DAY) entry.paths[path] = count;
  }
  const seen = new Set(entry.visitors);
  for (const v of batch.visitors) {
    if (seen.size >= MAX_VISITORS_PER_DAY) break;
    if (!seen.has(v)) {
      seen.add(v);
      entry.visitors.push(v);
    }
  }
  return entry;
}

/** In-memory aggregation so the store is written once per flush, not per hit. */
export class PageviewBuffer {
  private days = new Map<string, { paths: Map<string, number>; visitors: Set<string> }>();

  add(day: string, path: string, visitorHash: string): void {
    let d = this.days.get(day);
    if (!d) this.days.set(day, (d = { paths: new Map(), visitors: new Set() }));
    d.paths.set(path, (d.paths.get(path) ?? 0) + 1);
    d.visitors.add(visitorHash);
  }

  drain(): PageviewBatch[] {
    const out = [...this.days].map(([day, d]) => ({
      day,
      paths: Object.fromEntries(d.paths),
      visitors: [...d.visitors],
    }));
    this.days.clear();
    return out;
  }
}
