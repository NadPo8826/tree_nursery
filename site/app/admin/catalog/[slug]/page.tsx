import { notFound } from "next/navigation";
import { repo } from "@/lib/db";
import { requireAdminPage } from "@/lib/admin-guard";
import { israelToday } from "@/lib/catalog";
import { decodeParam } from "@/lib/route-params";
import { ItemEditor } from "@/components/admin/catalog/ItemEditor";
import { ItemsSidebar } from "@/components/admin/catalog/ItemsSidebar";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Edit one item; on desktop the list sits beside the editor. */
export default async function EditItemPage({ params, searchParams }: Props) {
  await requireAdminPage();
  const slug = decodeParam((await params).slug);
  const [items, categories] = await Promise.all([repo.getItems(), repo.getCategories()]);
  const item = items.find((i) => i.slug === slug);
  if (!item) notFound();
  const today = israelToday();
  return (
    <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8">
      <aside className="hidden lg:block">
        <ItemsSidebar items={items} categories={categories} active={item.slug} today={today} />
      </aside>
      <ItemEditor
        key={item.rev}
        item={item}
        categories={categories}
        today={today}
        isNew={false}
        justSaved={(await searchParams).saved === "1"}
      />
    </div>
  );
}
