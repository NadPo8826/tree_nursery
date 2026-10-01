import Link from "next/link";
import { repo } from "@/lib/db";
import { requireAdminPage } from "@/lib/admin-guard";
import { israelToday } from "@/lib/catalog";
import { ADMIN_FILTERS, attentionReasons, filterAdminItems, type AdminFilter } from "@/lib/admin-catalog";
import { CatalogTabs, type CatalogTab } from "@/components/admin/catalog/CatalogTabs";
import { CategoriesTab } from "@/components/admin/catalog/CategoriesTab";
import { ItemRow } from "@/components/admin/catalog/ItemRow";
import { PromosTab } from "@/components/admin/catalog/PromosTab";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Outcome messages from the tab forms (fixed codes — nothing user-typed goes in the URL). */
const MESSAGES: Record<string, { text: string; ok: boolean }> = {
  "cat-saved": { text: "הקטגוריה נשמרה", ok: true },
  "cat-added": { text: "הקטגוריה נוספה — היא תוצג באתר כשיהיו בה פריטים", ok: true },
  "cat-deleted": { text: "הקטגוריה נמחקה", ok: true },
  "cat-in-use": { text: "יש בקטגוריה פריטים — העבירו אותם לקטגוריה אחרת קודם", ok: false },
  "cat-kind": { text: "אי אפשר לשנות סוג לקטגוריה שיש בה פריטים", ok: false },
  "cat-slug-taken": { text: "הכתובת הזו כבר בשימוש בקטגוריה אחרת", ok: false },
  "cat-invalid": { text: "בדקו את השם (2–40 תווים), הפתיח (עד 600) והכתובת (אותיות, ספרות ומקפים)", ok: false },
  "cat-missing": { text: "הקטגוריה לא נמצאה — אולי נמחקה בינתיים", ok: false },
  "promo-saved": { text: "המבצע עודכן", ok: true },
  "promo-removed": { text: "המבצע הוסר", ok: true },
  "promo-invalid": { text: "מבצע: אחוז שלם בין 1 ל־70, ותאריך סיום עד שנה קדימה", ok: false },
  "promo-missing": { text: "הפריט לא נמצא — אולי נמחק בינתיים", ok: false },
  deleted: { text: "הפריט נמחק", ok: true },
};

/** /admin/catalog — items (default), categories and promos. */
export default async function AdminCatalogPage({ searchParams }: Props) {
  await requireAdminPage();
  const sp = await searchParams;
  const tab: CatalogTab = first(sp.tab) === "categories" ? "categories" : first(sp.tab) === "promos" ? "promos" : "items";
  const [items, categories] = await Promise.all([repo.getItems(), repo.getCategories()]);
  const today = israelToday();
  const counts = { items: items.length, categories: categories.length, promos: items.filter((i) => i.promo).length };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[30px]">קטלוג</h1>
        {tab === "items" && (
          <Link
            href="/admin/catalog/new"
            className="flex h-11 items-center rounded-full bg-clay-deep px-[18px] text-[15px] font-bold text-white"
          >
            + פריט חדש
          </Link>
        )}
      </div>
      <CatalogTabs active={tab} counts={counts} />
      {MESSAGES[first(sp.msg)] && (
        <p
          role={MESSAGES[first(sp.msg)].ok ? "status" : "alert"}
          className={`mt-3 rounded-xl px-4 py-2.5 text-sm font-semibold ${
            MESSAGES[first(sp.msg)].ok ? "bg-[#F1EFDC] text-leaf-deep" : "bg-[#F6E3D6] text-clay-deep"
          }`}
        >
          {MESSAGES[first(sp.msg)].text}
        </p>
      )}
      {tab === "items" && <ItemsTab sp={sp} today={today} items={items} categories={categories} />}
      {tab === "categories" && <CategoriesTab categories={categories} items={items} />}
      {tab === "promos" && <PromosTab items={items} today={today} />}
    </div>
  );
}

function ItemsTab({
  sp,
  today,
  items,
  categories,
}: {
  sp: Record<string, string | string[] | undefined>;
  today: string;
  items: Awaited<ReturnType<typeof repo.getItems>>;
  categories: Awaited<ReturnType<typeof repo.getCategories>>;
}) {
  const q = first(sp.q).slice(0, 60);
  const f = (ADMIN_FILTERS.find((x) => x.key === first(sp.f))?.key ?? "all") as AdminFilter;
  const byCat = new Map(categories.map((c) => [c.slug, c]));
  const reasons = new Map(items.map((i) => [i.slug, attentionReasons(i, byCat.get(i.categorySlug), today)]));
  const attentionCount = [...reasons.values()].filter((r) => r.length > 0).length;
  const shown = filterAdminItems(items, categories, q, f, today);
  const href = (key: AdminFilter) => {
    const p = new URLSearchParams();
    if (key !== "all") p.set("f", key);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/admin/catalog?${s}` : "/admin/catalog";
  };

  return (
    <>
      <form method="get" action="/admin/catalog" className="mt-3" role="search">
        {f !== "all" && <input type="hidden" name="f" value={f} />}
        <label className="flex h-[46px] items-center gap-2 rounded-[14px] border-[1.5px] border-line-warm bg-card px-3.5 text-ink-muted focus-within:border-clay-deep">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            name="q"
            defaultValue={q}
            aria-label="חיפוש פריט"
            placeholder="חיפוש לפי שם או מספר עץ"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
      </form>
      <nav aria-label="סינון" className="no-scrollbar -mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {ADMIN_FILTERS.map((x) => (
          <Link
            key={x.key}
            href={href(x.key)}
            aria-current={x.key === f ? "page" : undefined}
            className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-[13px] ${
              x.key === f ? "border-soil bg-soil text-cream" : "border-line-warm hover:border-clay-deep"
            }`}
          >
            {x.labelHe}
            {x.key === "attention" && attentionCount > 0 && ` · ${attentionCount}`}
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="mt-6 rounded-[16px_16px_40px_16px] border-[1.5px] border-dashed border-line-warm p-6 text-center text-sm text-ink-soft">
          {items.length === 0 ? "הקטלוג ריק — התחילו ב„+ פריט חדש”." : "אין פריטים שמתאימים לסינון."}
        </p>
      ) : (
        <ul className="mt-2.5 flex flex-col gap-2.5 pb-10">
          {shown.map((item) => (
            <ItemRow
              key={item.slug}
              item={item}
              categoryName={byCat.get(item.categorySlug)?.nameHe ?? ""}
              attention={reasons.get(item.slug) ?? []}
              today={today}
            />
          ))}
        </ul>
      )}
    </>
  );
}
