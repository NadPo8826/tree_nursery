import { revalidatePath } from "next/cache";

/**
 * Every catalog write (admin panel, Telegram secretary) makes the public
 * pages fresh at once: prices, photos and deals show on every page, and
 * the sitemap lists the items. Never throws — the write already happened.
 */
export function publishCatalogChange(): void {
  try {
    revalidatePath("/", "layout");
    revalidatePath("/sitemap.xml");
  } catch (e) {
    console.error("revalidate after catalog change failed:", e);
  }
}
