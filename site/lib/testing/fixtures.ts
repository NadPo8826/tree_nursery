import type { CatalogItem, Category } from "@/lib/types";

/** A valid stock tree; override what a test cares about. */
export function makeItem(over: Partial<CatalogItem> = {}): CatalogItem {
  return {
    slug: "kermes-oak",
    kind: "tree",
    categorySlug: "צל-ונוי",
    nameHe: "אלון מצוי",
    descriptionHe: "",
    aiNotesHe: "",
    photos: [],
    availability: "available",
    starred: false,
    sort: 0,
    options: [{ id: "main", labelHe: "", specHe: "", price: 4200, sort: 0 }],
    specLines: [],
    speciesLatin: "",
    unique: false,
    tagCode: "",
    requirementsHe: "",
    rev: 1,
    ...over,
  };
}

export function makeCategory(over: Partial<Category> = {}): Category {
  return { slug: "צל-ונוי", nameHe: "צל ונוי", kind: "tree", introHe: "", sort: 1, ...over };
}
