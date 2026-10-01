import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { repo } from "@/lib/db";
import { getPublicCatalog } from "@/lib/catalog-data";
import {
  catalogHref,
  categoryMembers,
  filterItems,
  isFiltered,
  parseCatalogQuery,
} from "@/lib/public-catalog";
import { catalogMetadata, decodeParam } from "@/lib/route-params";
import { safeJsonLd, siteUrl } from "@/lib/seo";
import { FilterChips } from "@/components/catalog/FilterChips";
import { ResultsGrid } from "@/components/catalog/ResultsGrid";
import { SearchBox } from "@/components/catalog/SearchBox";

/**
 * A category landing page (עצי-זית, השקיה…, and the built-in דיירים-ותיקים):
 * the owner's intro, the category's items, quick filters. Serves search
 * engines and the chips on /catalog alike.
 */
export const revalidate = 60;
export const dynamicParams = true; // new admin categories work without a rebuild

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateStaticParams() {
  const catalog = await getPublicCatalog();
  return catalog.categories.map((c) => ({ category: c.slug }));
}

async function load(raw: string) {
  const slug = decodeParam(raw);
  if (!slug) return null;
  const catalog = await getPublicCatalog();
  const category = catalog.categories.find((c) => c.slug === slug);
  return category ? { catalog, category, members: categoryMembers(catalog, slug) } : null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [found, settings] = await Promise.all([load((await params).category), repo.getSettings()]);
  if (!found) return { title: "קטלוג" };
  const { category } = found;
  return catalogMetadata(parseCatalogQuery(await searchParams), category.href, {
    title: category.kind === "tree" ? `${category.nameHe} — עצים בוגרים למכירה` : category.nameHe,
    description:
      category.introHe ||
      `${category.nameHe} במשתלת ${settings.siteName}: עמוד לכל פריט, מחירים החל מ־ ובקשת הצעת מחיר אחת לכל הרשימה.`,
  });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const found = await load((await params).category);
  if (!found) notFound();
  const { catalog, category, members } = found;
  const query = parseCatalogQuery(await searchParams);
  const filtered = isFiltered(query);
  const shown = filtered ? filterItems(members, query) : members;
  const base = siteUrl();
  const isVeterans = category.system === "veterans";

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: category.nameHe,
    itemListElement: members.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.nameHe,
      url: `${base}${item.href}`,
    })),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-3 md:px-12 md:pt-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(itemListJsonLd) }} />
      <nav aria-label="פירורי לחם" className="flex items-center gap-1.5 text-[13px] text-ink-muted">
        <Link href="/catalog" className="flex min-h-11 items-center hover:text-ink">
          קטלוג
        </Link>
        <span aria-hidden>/</span>
        <span className="font-semibold text-ink" aria-current="page">
          {category.nameHe}
        </span>
      </nav>
      <div className="md:flex md:items-end md:justify-between md:gap-10">
        <div>
          <h1 className="font-display text-[30px] leading-tight md:text-[42px]">
            {isVeterans && <span className="text-gold">✦ </span>}
            {category.nameHe}
          </h1>
          {category.introHe && (
            <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-ink-soft">{category.introHe}</p>
          )}
        </div>
        <SearchBox action={category.href} query={query} className="mt-3 md:mt-0 md:w-[320px] md:shrink-0" />
      </div>
      <FilterChips categories={catalog.categories} active={category.slug} query={query} />

      <div className="mt-5 flex items-baseline justify-between gap-3">
        <p className="text-sm text-ink-muted">
          {filtered
            ? `${shown.length === 1 ? "פריט אחד" : `${shown.length} פריטים`} מתוך ${members.length} בקטגוריה`
            : members.length === 1
              ? "פריט אחד"
              : `${members.length} פריטים`}
        </p>
        {filtered && (
          <Link href={category.href} className="flex min-h-11 shrink-0 items-center text-sm font-bold text-clay-deep">
            ניקוי הסינון
          </Link>
        )}
      </div>
      <ResultsGrid
        items={shown}
        {...(filtered && {
          widerHref: catalogHref(category.href, { q: "", filters: [] }),
          widerLabel: `כל ${category.nameHe}`,
        })}
      />
    </div>
  );
}
