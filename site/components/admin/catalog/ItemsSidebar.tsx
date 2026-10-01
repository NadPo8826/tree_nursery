import { attentionReasons } from "@/lib/admin-catalog";
import type { CatalogItem, Category } from "@/lib/types";
import { ItemRow } from "./ItemRow";

/** Desktop: the items list beside the editor, the open item highlighted. */
export function ItemsSidebar({
  items,
  categories,
  active,
  today,
}: {
  items: CatalogItem[];
  categories: Category[];
  active: string;
  today: string;
}) {
  const byCat = new Map(categories.map((c) => [c.slug, c]));
  return (
    <nav aria-label="פריטים בקטלוג" className="sticky top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto pe-1">
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => (
          <ItemRow
            key={item.slug}
            item={item}
            categoryName={byCat.get(item.categorySlug)?.nameHe ?? ""}
            attention={attentionReasons(item, byCat.get(item.categorySlug), today)}
            today={today}
            active={item.slug === active}
            compact
          />
        ))}
      </ul>
    </nav>
  );
}
