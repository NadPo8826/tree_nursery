import type { Metadata } from "next";
import Link from "next/link";
import { getPublicCatalog } from "@/lib/catalog-data";
import { catalogShelves, filterItems, isFiltered, parseCatalogQuery } from "@/lib/public-catalog";
import { catalogMetadata } from "@/lib/route-params";
import { DealsBand } from "@/components/catalog/DealsBand";
import { FilterChips } from "@/components/catalog/FilterChips";
import { ItemCard } from "@/components/catalog/ItemCard";
import { ResultsGrid } from "@/components/catalog/ResultsGrid";
import { SearchBox } from "@/components/catalog/SearchBox";
import { Shelf } from "@/components/catalog/Shelf";

export const revalidate = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return catalogMetadata(parseCatalogQuery(await searchParams), "/catalog", {
    title: "קטלוג — עצים בוגרים ומה שצריך כדי שיקלטו",
    description:
      "עצים בוגרים, דיירים ותיקים יחידים במינם ומוצרי השקיה ושתילה — מחירים החל מ־, מבצעים, ובקשת הצעת מחיר אחת לכל הרשימה.",
  });
}

/**
 * The store: search, category chips, quick filters, the deals band and a
 * shelf per category (veterans first). Any search/filter switches to a
 * results grid.
 */
export default async function CatalogPage({ searchParams }: Props) {
  const query = parseCatalogQuery(await searchParams);
  const catalog = await getPublicCatalog();
  const filtered = isFiltered(query);
  const results = filtered ? filterItems(catalog.items, query) : [];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:px-12 md:pt-10">
      <div className="md:flex md:items-end md:justify-between md:gap-10">
        <div>
          <h1 className="font-display text-[32px] leading-tight md:text-[44px]">קטלוג</h1>
          <p className="mt-1 hidden max-w-xl text-[15px] text-ink-soft md:block">
            עצים בוגרים — ומה שצריך כדי שיקלטו. מחיר החל מ־ לכל פריט, והצעה מסודרת לפי המקום שלכם.
          </p>
        </div>
        <SearchBox action="/catalog" query={query} className="mt-2.5 md:mt-0 md:w-[340px] md:shrink-0" />
      </div>
      <FilterChips categories={catalog.categories} active={null} query={query} />

      {filtered ? (
        <section aria-labelledby="results-title" className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="results-title" className="font-display text-2xl">
              {query.q ? <>תוצאות עבור „{query.q}”</> : "תוצאות"}
              <span className="font-body text-sm font-normal text-ink-muted">
                {" "}
                · {results.length === 1 ? "פריט אחד" : `${results.length} פריטים`}
              </span>
            </h2>
            <Link href="/catalog" className="flex min-h-11 shrink-0 items-center text-sm font-bold text-clay-deep">
              ניקוי הסינון
            </Link>
          </div>
          <ResultsGrid items={results} widerHref="/catalog" widerLabel="לכל הקטלוג" />
        </section>
      ) : catalog.items.length === 0 ? (
        <div className="mt-10 rounded-[22px_22px_22px_64px] border-[1.5px] border-line-warm bg-card p-10 text-center">
          <p className="font-display text-2xl">הקטלוג מתעדכן</p>
          <p className="mt-2 text-sm text-ink-soft">בקרוב כאן — ובינתיים, דברו איתנו ונספר מה יש בשורות.</p>
        </div>
      ) : (
        <>
          <DealsBand deals={catalog.deals} />
          {catalogShelves(catalog).map(({ category, items }) => (
            <Shelf
              key={category.slug}
              title={category.nameHe}
              count={category.count}
              intro={category.introHe}
              href={category.href}
            >
              {items.map((item) => (
                <ItemCard key={item.slug} item={item} variant="shelf" />
              ))}
            </Shelf>
          ))}
        </>
      )}
    </div>
  );
}
