import Link from "next/link";
import { ChipScroller } from "./ChipScroller";
import {
  QUICK_FILTERS,
  catalogHref,
  categoryHref,
  type CatalogQuery,
  type PublicCategory,
} from "@/lib/public-catalog";

function Chip({ href, active, gold = false, children }: { href: string; active: boolean; gold?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`flex h-11 shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-deep ${
        active
          ? "border-soil bg-soil font-medium text-cream"
          : `${gold ? "border-gold" : "border-line-warm"} text-ink hover:border-clay-deep`
      }`}
    >
      {children}
      {active && (
        <span aria-hidden className="ms-1.5">
          ✓
        </span>
      )}
    </Link>
  );
}

/**
 * Category chips (links to category pages) and quick-filter toggles
 * (links that add/remove ?f=). Both keep the other active filters.
 */
export function FilterChips({
  categories,
  active,
  query,
}: {
  categories: PublicCategory[];
  active: string | null;
  query: CatalogQuery;
}) {
  const base = active ? categoryHref(active) : "/catalog";
  const toggle = (key: CatalogQuery["filters"][number]) => ({
    ...query,
    filters: query.filters.includes(key) ? query.filters.filter((f) => f !== key) : [...query.filters, key],
  });
  return (
    <div className="md:flex md:flex-wrap md:items-center md:gap-2">
      <ChipScroller
        role="navigation"
        label="קטגוריות"
        className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pt-2.5 md:mx-0 md:flex-wrap md:overflow-visible md:px-0"
      >
        <Chip href={catalogHref("/catalog", query)} active={active === null}>
          הכול
        </Chip>
        {categories.map((c) => (
          <Chip key={c.slug} href={catalogHref(c.href, query)} active={c.slug === active}>
            {c.nameHe}
          </Chip>
        ))}
      </ChipScroller>
      <span aria-hidden className="mx-1 mt-2.5 hidden h-6 w-px bg-line-warm md:block" />
      <ChipScroller
        role="group"
        label="סינון מהיר"
        className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pt-2.5 md:mx-0 md:overflow-visible md:px-0"
      >
        {QUICK_FILTERS.map((f) => (
          <Chip key={f.key} href={catalogHref(base, toggle(f.key))} active={query.filters.includes(f.key)} gold={f.key === "star"}>
            {f.labelHe}
          </Chip>
        ))}
      </ChipScroller>
    </div>
  );
}
