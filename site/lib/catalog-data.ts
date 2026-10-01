import { cache } from "react";
import { israelToday } from "@/lib/catalog";
import { repo } from "@/lib/db";
import { buildPublicCatalog, type PublicCatalog } from "@/lib/public-catalog";

/**
 * The public catalog for the current request (one DB read per render).
 * Server-only by construction: it reads the repo; pages hand its
 * PublicItems — never CatalogItems — to client components.
 */
export const getPublicCatalog = cache(async (): Promise<PublicCatalog> => {
  const [items, categories, settings] = await Promise.all([
    repo.getItems(),
    repo.getCategories(),
    repo.getSettings(),
  ]);
  return buildPublicCatalog(items, categories, settings, israelToday());
});
