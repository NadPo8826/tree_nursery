"use server";

import { revalidatePath } from "next/cache";
import { repo } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";
import { publishCatalogChange } from "@/lib/catalog-publish";
import type { Availability } from "@/lib/types";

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
