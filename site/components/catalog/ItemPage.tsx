import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getPublicCatalog } from "@/lib/catalog-data";
import { repo } from "@/lib/db";
import { promoEnds } from "@/lib/format";
import { breadcrumbJsonLd, findItemForRoute, itemJsonLd } from "@/lib/item-jsonld";
import type { PublicItem } from "@/lib/public-catalog";
import { safeJsonLd, siteUrl } from "@/lib/seo";
import type { ItemKind } from "@/lib/types";
import { ItemCard } from "./ItemCard";
import { ItemGallery } from "./ItemGallery";
import { ItemPurchase } from "./ItemPurchase";
import { PriceTag } from "./PriceTag";
import { Shelf } from "./Shelf";

type Params = Promise<{ slug: string }>;

/** /tree/<slug> and /product/<slug> share everything below. */
export async function itemStaticParams(kind: ItemKind) {
  const catalog = await getPublicCatalog();
  return catalog.items.filter((i) => i.kind === kind).map((i) => ({ slug: i.slug }));
}

export async function itemMetadata(kind: ItemKind, params: Params): Promise<Metadata> {
  const [catalog, settings] = await Promise.all([getPublicCatalog(), repo.getSettings()]);
  const found = findItemForRoute(catalog, (await params).slug, kind);
  if (!found || !("item" in found)) return { title: "קטלוג" };
  const { item } = found;
  const description =
    item.descriptionHe.slice(0, 155) ||
    `${item.nameHe}${item.categoryName ? ` — ${item.categoryName}` : ""} במשתלת ${settings.siteName}. מחיר, גדלים ובקשת הצעת מחיר.`;
  return {
    title: item.nameHe,
    description,
    alternates: { canonical: item.href },
    ...(item.photos[0] && { openGraph: { images: [item.photos[0]] } }),
  };
}

export async function ItemRoute({ kind, params }: { kind: ItemKind; params: Params }) {
  const [catalog, settings] = await Promise.all([getPublicCatalog(), repo.getSettings()]);
  const found = findItemForRoute(catalog, (await params).slug, kind);
  if (!found) notFound();
  if ("redirect" in found) permanentRedirect(found.redirect);
  const { item } = found;
  const related = catalog.items.filter((i) => i.categorySlug === item.categorySlug && i.slug !== item.slug).slice(0, 8);
  const category = catalog.categories.find((c) => c.slug === item.categorySlug);
  return <ItemPage item={item} related={related} categoryHref={category?.href} whatsapp={settings.whatsapp} proPhone={settings.proPhone} />;
}

function specRows(item: PublicItem): [string, string][] {
  const rows: [string, string][] = [];
  if (item.unique) {
    if (item.ageYears) rows.push(["גיל משוער", `~${item.ageYears} שנה`]);
    if (item.heightM) rows.push(["גובה נוכחי", `${item.heightM} מ׳`]);
    if (item.trunkDiameterCm) rows.push(["קוטר גזע", `${item.trunkDiameterCm} ס״מ`]);
    if (item.rootBallWeightKg) rows.push(["משקל גוש", `~${(item.rootBallWeightKg / 1000).toFixed(1)} טון`]);
  }
  for (const line of item.specLines) rows.push([line.k, line.v]);
  if (item.requirementsHe) rows.push(["דרישות", item.requirementsHe]);
  return rows;
}

function ItemPage({
  item,
  related,
  categoryHref,
  whatsapp,
  proPhone,
}: {
  item: PublicItem;
  related: PublicItem[];
  categoryHref?: string;
  whatsapp: string;
  proPhone: string;
}) {
  const base = siteUrl();
  const trail = [
    { name: "קטלוג", path: "/catalog" },
    ...(categoryHref ? [{ name: item.categoryName, path: categoryHref }] : []),
    { name: item.nameHe, path: item.href },
  ];
  const specs = specRows(item);
  const badge = "rounded-[10px] px-2.5 py-0.5 text-xs font-bold";

  return (
    <div className="mx-auto max-w-6xl px-4 pb-36 pt-1 md:px-12 md:pb-16 md:pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(itemJsonLd(item, base)) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd(trail, base)) }} />
      <nav aria-label="פירורי לחם" className="flex items-center gap-1.5 text-[13px] text-ink-muted">
        <Link href="/catalog" className="flex min-h-11 items-center hover:text-ink">
          קטלוג
        </Link>
        {categoryHref && (
          <>
            <span aria-hidden>/</span>
            <Link href={categoryHref} className="flex min-h-11 items-center hover:text-ink">
              {item.categoryName}
            </Link>
          </>
        )}
      </nav>

      <div className="grid items-start gap-6 md:grid-cols-2 md:gap-12">
        <ItemGallery
          photos={item.photos}
          nameHe={item.nameHe}
          kind={item.kind}
          badges={
            <span
              className={`absolute start-3 top-3 ${badge} text-white ${item.availability === "sold" ? "bg-ink-muted" : "bg-leaf"}`}
            >
              {item.availability === "sold" ? "אזל" : "במלאי"}
            </span>
          }
        />

        <div>
          <div className="flex flex-wrap items-center gap-2">
            {item.unique && <span className={`${badge} bg-soil text-gold-bright`}>✦ דייר ותיק — עץ יחיד במינו</span>}
            {item.starred && <span className={`${badge} bg-soil text-gold-bright`}>★ בחירת המשתלה</span>}
            {item.promo && (
              <span className={`${badge} bg-clay-deep text-white`}>
                מבצע <bdi dir="ltr">-{item.promo.percent}%</bdi>
                {item.promo.endsOn && ` · ${promoEnds(item.promo.endsOn)}`}
              </span>
            )}
          </div>
          <h1 className="mt-2 font-display text-[32px] leading-tight md:text-[42px]">{item.nameHe}</h1>
          {(item.speciesLatin || (item.unique && item.tagCode)) && (
            <p className="flex flex-wrap gap-x-3 text-sm text-ink-muted">
              {item.speciesLatin && <i dir="ltr">{item.speciesLatin}</i>}
              {item.unique && item.tagCode && <span>עץ מס׳ {item.tagCode}</span>}
            </p>
          )}
          {item.descriptionHe && (
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{item.descriptionHe}</p>
          )}
          {item.options.length <= 1 && <PriceTag item={item} className="mt-4 text-xl" />}

          <ItemPurchase
            item={{
              slug: item.slug,
              nameHe: item.nameHe,
              unique: item.unique,
              tagCode: item.tagCode,
              availability: item.availability,
              options: item.options,
            }}
            whatsapp={whatsapp}
          />

          <p className="mt-5 rounded-[14px] bg-sand px-3.5 py-3 text-[13px] leading-relaxed text-ink-soft">
            המחיר הוא לפריט במשתלה. הובלה, מנוף ונטיעה תלויים במקום — הם מופיעים בהצעה המסודרת שנשלח לכם.
          </p>

          {specs.length > 0 && (
            <section className="mt-6 border-t-[1.5px] border-line-sand pt-4">
              <h2 className="text-base font-bold">מפרט</h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
                {specs.map(([k, v]) => (
                  <div key={k} className={v.length > 24 ? "col-span-2" : ""}>
                    <dt className="text-xs text-ink-muted">{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <p className="mt-6 text-xs text-ink-muted">אנשי מקצוע ורשויות: קו ישיר {proPhone}</p>
        </div>
      </div>

      {related.length > 0 && categoryHref && (
        <Shelf title={item.categoryName} heading={`עוד מ${item.categoryName}`} href={categoryHref}>
          {related.map((r) => (
            <ItemCard key={r.slug} item={r} variant="shelf" />
          ))}
        </Shelf>
      )}
    </div>
  );
}
