"use server";

import { revalidatePath } from "next/cache";
import { repo } from "@/lib/db";
import type { Tree } from "@/lib/types";
import { saveImage } from "@/lib/uploads";
import { legacyPromo } from "@/lib/db/tree-adapter";
import { requireAdmin } from "@/lib/admin-guard";
import { formNumber } from "@/lib/form-values";

/** Legacy tree editor actions — removed with /admin/trees once /admin/catalog replaces it (phase 4, Task 6). */


export async function saveTreeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "").trim();
  if (!slug) return;
  const existing = await repo.getTree(slug);

  const saleType = (formData.get("saleType") ??
    existing?.saleType ??
    "stock") as Tree["saleType"];

  const tree: Tree = {
    slug,
    code: String(formData.get("code") ?? existing?.code ?? "").trim(),
    nameHe: String(formData.get("nameHe") ?? existing?.nameHe ?? "").trim(),
    speciesLatin: String(
      formData.get("speciesLatin") ?? existing?.speciesLatin ?? "",
    ).trim(),
    categoryHe: String(
      formData.get("categoryHe") ?? existing?.categoryHe ?? "",
    ).trim(),
    storyHe: String(formData.get("storyHe") ?? existing?.storyHe ?? "").trim(),
    aiNotesHe: String(formData.get("aiNotesHe") ?? existing?.aiNotesHe ?? "")
      .trim()
      .slice(0, 1500),
    // specs persist in the DB regardless of sale type (so flipping a tree
    // unique↔stock never loses data); the site and the AI tool display
    // them only for one-of-a-kind trees — the gating lives at the presentation layer
    heightM: formNumber(formData, "heightM", existing?.heightM ?? 0),
    trunkDiameterCm: formNumber(
      formData,
      "trunkDiameterCm",
      existing?.trunkDiameterCm ?? 0,
    ),
    ageYears: formNumber(formData, "ageYears", existing?.ageYears ?? 0),
    rootBallWeightKg:
      formNumber(formData, "rootBallWeightKg", existing?.rootBallWeightKg ?? 0) ||
      undefined,
    requirementsHe:
      String(
        formData.get("requirementsHe") ?? existing?.requirementsHe ?? "",
      ).trim() || undefined,
    price: formNumber(formData, "price", existing?.price ?? 0),
    promoPrice: formNumber(formData, "promoPrice", existing?.promoPrice ?? 0) || undefined,
    // per-tree price hiding is gone (catalog v2): a hidden price would be erased
    priceMode: "from",
    saleType,
    // one-of-a-kind trees use a shown/hidden checkbox; stock uses the במלאי/אזל select
    availability: formData.has("displayed")
      ? "available"
      : saleType === "unique" && formData.has("saleType")
        ? "sold"
        : ((formData.get("availability") ??
            existing?.availability ??
            "available") as Tree["availability"]),
    // "first on homepage" is a one-of-a-kind-only concept
    featured: saleType === "unique" && formData.get("featured") === "on",
    photos: existing?.photos ?? [],
  };
  if (!tree.nameHe) return;
  // same promo rule as the bot and the store: a promo outside 1–70% is refused
  // rather than silently dropped (phase 4's editor shows the reason inline)
  if (legacyPromo(tree.price > 0 ? tree.price : null, tree.promoPrice).kind === "invalid") return;

  // The tag number is identity, not homework: auto-assign the next free one.
  if (!tree.code) {
    const taken = (await repo.getTrees()).map((t) => Number(t.code) || 0);
    tree.code = String(Math.max(100, ...taken) + 1);
  }

  await repo.upsertTree(tree);
  revalidatePath("/admin/trees");
  revalidatePath("/catalog");
  revalidatePath("/");
}

export async function deleteTreeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  if (slug) {
    await repo.deleteTree(slug);
    revalidatePath("/admin/trees");
    revalidatePath("/catalog");
  }
}

export async function uploadTreePhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const file = formData.get("photo");
  const tree = await repo.getTree(slug);
  if (!tree || !(file instanceof File) || file.size === 0) return;
  const url = await saveImage(Buffer.from(await file.arrayBuffer()), slug);
  if (!url) return;

  tree.photos = [...tree.photos, url];
  await repo.upsertTree(tree);
  revalidatePath("/", "layout");
}

export async function removeTreePhotoAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const slug = String(formData.get("slug") ?? "");
  const photo = String(formData.get("photo") ?? "");
  const tree = await repo.getTree(slug);
  if (!tree) return;
  tree.photos = tree.photos.filter((p) => p !== photo);
  await repo.upsertTree(tree);
  revalidatePath("/", "layout");
}
