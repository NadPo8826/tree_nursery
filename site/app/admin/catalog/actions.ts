"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { repo } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { publishCatalogChange } from "@/lib/catalog-publish";
import { israelToday } from "@/lib/catalog";
import { toCategorySlug, validateCategory, validateItem } from "@/lib/catalog-validate";
import { CategoryInUseError } from "@/lib/db/items";
import type { Availability, ItemKind } from "@/lib/types";

/** Catalog admin actions. Every action checks the session first. */

function changed(): void {
  publishCatalogChange();
  revalidatePath("/admin/catalog");
}

/** ★ on/off from the items list. */
export async function toggleStarAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (!(await repo.getItem(slug))) return;
  await repo.setItemStar(slug, formData.get("starred") === "on");
  changed();
}

/** במלאי / אזל from the items list (hidden is set in the editor). */
export async function setStockAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const availability = String(formData.get("availability") ?? "") as Availability;
  if (!["available", "sold"].includes(availability)) return;
  if (!(await repo.getItem(slug))) return;
  await repo.setItemAvailability(slug, availability);
  changed();
}

function backTo(tab: "categories" | "promos", msg: string): never {
  redirect(`/admin/catalog?tab=${tab}&msg=${msg}`);
}

/** Edit a category: name, kind, intro, and (advanced) its URL slug. */
export async function saveCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const categories = await repo.getCategories();
  const existing = categories.find((c) => c.slug === slug);
  if (!existing) backTo("categories", "cat-missing");
  const nextSlug = String(formData.get("newSlug") ?? "").trim().normalize("NFC") || slug;
  const result = validateCategory({
    slug: nextSlug,
    nameHe: String(formData.get("nameHe") ?? ""),
    kind: String(formData.get("kind") ?? "") as ItemKind,
    introHe: String(formData.get("introHe") ?? ""),
    sort: existing!.sort,
  });
  if (!result.ok) backTo("categories", "cat-invalid");
  try {
    if (nextSlug !== slug) {
      if (categories.some((c) => c.slug === nextSlug)) backTo("categories", "cat-slug-taken");
      await repo.renameCategory(slug, nextSlug);
    }
    await repo.upsertCategory(result.value);
  } catch (e) {
    if (e instanceof CategoryInUseError) backTo("categories", "cat-kind");
    throw e;
  }
  changed();
  backTo("categories", "cat-saved");
}

/** New category from a name + kind; the slug is derived and made unique. */
export async function addCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const nameHe = String(formData.get("nameHe") ?? "");
  const kind = String(formData.get("kind") ?? "") as ItemKind;
  const categories = await repo.getCategories();
  const taken = new Set(categories.map((c) => c.slug));
  const base = toCategorySlug(nameHe);
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  const result = validateCategory({
    slug,
    nameHe,
    kind,
    introHe: "",
    sort: Math.max(-1, ...categories.map((c) => c.sort)) + 1,
  });
  if (!result.ok) backTo("categories", "cat-invalid");
  await repo.upsertCategory(result.value);
  changed();
  backTo("categories", "cat-added");
}

/** ▲/▼ — the category order is the shelf order on the site. */
export async function moveCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const dir = formData.get("dir") === "up" ? -1 : 1;
  const order = (await repo.getCategories()).map((c) => c.slug);
  const i = order.indexOf(slug);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  await repo.reorderCategories(order);
  changed();
}

/** Delete an empty category (the form's confirm step sets confirm=yes). */
export async function deleteCategoryAction(formData: FormData): Promise<void> {
  await requireAdmin();
  if (formData.get("confirm") !== "yes") return;
  try {
    await repo.deleteCategory(String(formData.get("slug") ?? ""));
  } catch (e) {
    if (e instanceof CategoryInUseError) backTo("categories", "cat-in-use");
    throw e;
  }
  changed();
  backTo("categories", "cat-deleted");
}

/** Set, change or remove an item's promo; validated by the one item validator. */
export async function setPromoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const item = await repo.getItem(String(formData.get("slug") ?? ""));
  if (!item) backTo("promos", "promo-missing");
  if (formData.get("remove") === "1") {
    await repo.setItemPromo(item!.slug, undefined);
    changed();
    backTo("promos", "promo-removed");
  }
  const endsOn = String(formData.get("endsOn") ?? "").trim();
  const result = validateItem(
    { ...item!, promo: { percent: Number(formData.get("percent")), ...(endsOn && { endsOn }) } },
    israelToday(),
  );
  if (!result.ok || !result.value.promo) backTo("promos", "promo-invalid");
  await repo.setItemPromo(item!.slug, result.value.promo);
  changed();
  backTo("promos", "promo-saved");
}
