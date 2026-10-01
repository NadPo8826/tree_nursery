import type { CatalogQuery } from "@/lib/public-catalog";

/** Plain GET search form — works before hydration; keeps the active quick filters. */
export function SearchBox({ action, query, className = "" }: { action: string; query: CatalogQuery; className?: string }) {
  return (
    <form role="search" method="get" action={action} className={className}>
      <label className="flex h-12 items-center gap-1 rounded-full border-[1.5px] border-line-warm bg-card pe-4 ps-1 text-ink-muted focus-within:border-clay-deep">
        <button
          type="submit"
          aria-label="חיפוש"
          className="grid size-11 shrink-0 place-items-center rounded-full hover:text-clay-deep"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </button>
        <span className="sr-only">חיפוש בקטלוג</span>
        <input
          type="search"
          name="q"
          defaultValue={query.q}
          maxLength={60}
          enterKeyHint="search"
          placeholder="חיפוש עץ או מוצר"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
        />
      </label>
      {query.filters.length > 0 && <input type="hidden" name="f" value={query.filters.join(",")} />}
    </form>
  );
}
