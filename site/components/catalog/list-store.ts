import {
  LEGACY_LIST_KEY,
  LIST_KEY,
  migrateLegacyList,
  parseList,
  type ListEntry,
} from "@/lib/request-list";

/**
 * The request list as an external store over localStorage, read with
 * useSyncExternalStore: the server snapshot is always empty, the client
 * reads storage after hydration, and other tabs stay in sync through the
 * "storage" event. Storage failures (private mode, quota) degrade to an
 * in-memory list for the visit.
 */
const EMPTY: ListEntry[] = [];
let cache: ListEntry[] | null = null;
const listeners = new Set<() => void>();

function read(): ListEntry[] {
  if (cache) return cache;
  try {
    cache = parseList(localStorage.getItem(LIST_KEY));
    const legacy = localStorage.getItem(LEGACY_LIST_KEY);
    if (cache.length === 0 && legacy) {
      cache = migrateLegacyList(legacy);
      localStorage.setItem(LIST_KEY, JSON.stringify(cache));
    }
    if (legacy) localStorage.removeItem(LEGACY_LIST_KEY);
  } catch {
    cache = cache ?? [];
  }
  return cache;
}

function onStorage(e: StorageEvent) {
  if (e.key !== LIST_KEY) return;
  cache = null;
  for (const l of listeners) l();
}

export const listStore = {
  subscribe(listener: () => void) {
    if (listeners.size === 0) window.addEventListener("storage", onStorage);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot: read,
  getServerSnapshot: () => EMPTY,
  update(change: (list: ListEntry[]) => ListEntry[]) {
    const next = change(read());
    if (next === cache) return;
    cache = next;
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — the list lives in memory for this visit */
    }
    for (const l of listeners) l();
  },
};
