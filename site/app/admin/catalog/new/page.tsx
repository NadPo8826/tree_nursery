import { repo } from "@/lib/db";
import { requireAdminPage } from "@/lib/admin-guard";
import { newOptionId } from "@/lib/admin-catalog";
import { israelToday } from "@/lib/catalog";
import { ItemEditor } from "@/components/admin/catalog/ItemEditor";
import type { CatalogItem } from "@/lib/types";

/** A new tree or product: the same editor, starting blank. */
export default async function NewItemPage() {
  await requireAdminPage();
  const categories = await repo.getCategories();
  const blank: CatalogItem = {
    slug: "",
    kind: "tree",
    categorySlug: categories.find((c) => c.kind === "tree")?.slug ?? "",
    nameHe: "",
    descriptionHe: "",
    aiNotesHe: "",
    photos: [],
    availability: "available",
    starred: false,
    sort: 0,
    options: [{ id: newOptionId(), labelHe: "", specHe: "", price: null, sort: 0 }],
    specLines: [],
    speciesLatin: "",
    unique: false,
    tagCode: "",
    requirementsHe: "",
    rev: 0,
  };
  return <ItemEditor item={blank} categories={categories} today={israelToday()} isNew justSaved={false} />;
}
