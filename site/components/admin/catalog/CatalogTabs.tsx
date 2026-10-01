import Link from "next/link";

export type CatalogTab = "items" | "categories" | "promos";

const TABS: { key: CatalogTab; labelHe: string }[] = [
  { key: "items", labelHe: "פריטים" },
  { key: "categories", labelHe: "קטגוריות" },
  { key: "promos", labelHe: "מבצעים" },
];

/** The admin catalog's three areas as a segmented control (plain links). */
export function CatalogTabs({ active, counts }: { active: CatalogTab; counts: Record<CatalogTab, number> }) {
  return (
    <nav aria-label="אזורי הקטלוג" className="mt-3.5 flex rounded-full bg-sand p-[3px]">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.key === "items" ? "/admin/catalog" : `/admin/catalog?tab=${t.key}`}
          aria-current={t.key === active ? "page" : undefined}
          className={`flex h-[42px] flex-1 items-center justify-center rounded-full text-sm ${
            t.key === active ? "bg-card font-bold shadow-[0_1px_4px_rgba(38,31,18,.15)]" : "hover:bg-card/60"
          }`}
        >
          {t.labelHe} · {counts[t.key]}
        </Link>
      ))}
    </nav>
  );
}
