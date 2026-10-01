import type { Db } from "./sqlite";
import type {
  Availability,
  CatalogItem,
  Category,
  ItemKind,
  ItemOption,
  Promo,
} from "@/lib/types";

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}
/** The item changed since it was read (spec §8.3) — re-read and retry. */
export class ItemConflictError extends Error {
  constructor(slug: string) {
    super(`item "${slug}" changed since it was read`);
    this.name = "ItemConflictError";
  }
}
export class CategoryInUseError extends Error {
  constructor(slug: string) {
    super(`category "${slug}" still has items`);
    this.name = "CategoryInUseError";
  }
}

interface ItemRow {
  slug: string;
  kind: ItemKind;
  category_slug: string;
  name_he: string;
  description_he: string;
  ai_notes_he: string;
  photos: string;
  availability: Availability;
  starred: number;
  sort: number;
  promo_percent: number | null;
  promo_ends_on: string | null;
  spec_lines: string;
  species_latin: string;
  is_unique: number;
  tag_code: string;
  height_m: number | null;
  trunk_cm: number | null;
  age_years: number | null;
  root_ball_kg: number | null;
  requirements_he: string;
  rev: number;
}
interface OptionRow {
  item_slug: string;
  id: string;
  label_he: string;
  spec_he: string;
  price: number | null;
  sort: number;
}
interface CategoryRow {
  slug: string;
  name_he: string;
  kind: ItemKind;
  intro_he: string;
  sort: number;
  system: "veterans" | null;
}

const orUndefined = (v: number | null): number | undefined => (v === null ? undefined : v);

function toItem(row: ItemRow, options: ItemOption[]): CatalogItem {
  return {
    slug: row.slug,
    kind: row.kind,
    categorySlug: row.category_slug,
    nameHe: row.name_he,
    descriptionHe: row.description_he,
    aiNotesHe: row.ai_notes_he,
    photos: JSON.parse(row.photos) as string[],
    availability: row.availability,
    starred: row.starred === 1,
    sort: row.sort,
    options,
    ...(row.promo_percent !== null
      ? { promo: { percent: row.promo_percent, ...(row.promo_ends_on ? { endsOn: row.promo_ends_on } : {}) } }
      : {}),
    specLines: JSON.parse(row.spec_lines) as { k: string; v: string }[],
    speciesLatin: row.species_latin,
    unique: row.is_unique === 1,
    tagCode: row.tag_code,
    heightM: orUndefined(row.height_m),
    trunkDiameterCm: orUndefined(row.trunk_cm),
    ageYears: orUndefined(row.age_years),
    rootBallWeightKg: orUndefined(row.root_ball_kg),
    requirementsHe: row.requirements_he,
    rev: row.rev,
  };
}

const toOption = (r: OptionRow): ItemOption => ({
  id: r.id,
  labelHe: r.label_he,
  specHe: r.spec_he,
  price: r.price,
  sort: r.sort,
});

const toCategory = (r: CategoryRow): Category => ({
  slug: r.slug,
  nameHe: r.name_he,
  kind: r.kind,
  introHe: r.intro_he,
  sort: r.sort,
});

function itemParams(item: Omit<CatalogItem, "rev">) {
  return {
    slug: item.slug,
    kind: item.kind,
    category_slug: item.categorySlug,
    name_he: item.nameHe,
    description_he: item.descriptionHe,
    ai_notes_he: item.aiNotesHe,
    photos: JSON.stringify(item.photos),
    availability: item.availability,
    starred: item.starred ? 1 : 0,
    sort: item.sort,
    promo_percent: item.promo?.percent ?? null,
    promo_ends_on: item.promo?.endsOn ?? null,
    spec_lines: JSON.stringify(item.specLines),
    species_latin: item.speciesLatin,
    is_unique: item.unique ? 1 : 0,
    tag_code: item.tagCode,
    height_m: item.heightM ?? null,
    trunk_cm: item.trunkDiameterCm ?? null,
    age_years: item.ageYears ?? null,
    root_ball_kg: item.rootBallWeightKg ?? null,
    requirements_he: item.requirementsHe,
  };
}

export interface ItemRepo {
  listItems(): CatalogItem[];
  getItem(slug: string): CatalogItem | undefined;
  insertItem(item: Omit<CatalogItem, "rev">): CatalogItem;
  updateItem(item: CatalogItem): CatalogItem;
  setStar(slug: string, starred: boolean): CatalogItem;
  setAvailability(slug: string, availability: Availability): CatalogItem;
  setPromo(slug: string, promo: Promo | undefined): CatalogItem;
  setOptionPrice(slug: string, optionId: string, price: number | null): CatalogItem;
  deleteItem(slug: string): void;
  listCategories(): Category[];
  getCategory(slug: string): Category | undefined;
  upsertCategory(category: Category): void;
  deleteCategory(slug: string): void;
  reorderCategories(slugs: string[]): void;
  /** New URL segment for a category; its items follow (FK ON UPDATE CASCADE). */
  renameCategory(from: string, to: string): void;
  /** Rename (when the slug changed) and edit in one transaction — all or nothing. */
  updateCategory(from: string, category: Category): void;
}

export function createItemRepo(db: Db): ItemRepo {
  const selectItems = db.prepare<[], ItemRow>("SELECT * FROM items ORDER BY sort, name_he");
  const selectItem = db.prepare<[string], ItemRow>("SELECT * FROM items WHERE slug = ?");
  const selectAllOptions = db.prepare<[], OptionRow>("SELECT * FROM item_options ORDER BY item_slug, sort");
  const selectOptions = db.prepare<[string], OptionRow>("SELECT * FROM item_options WHERE item_slug = ? ORDER BY sort");
  const insertItemRow = db.prepare(
    `INSERT INTO items (slug, kind, category_slug, name_he, description_he, ai_notes_he, photos, availability, starred, sort,
       promo_percent, promo_ends_on, spec_lines, species_latin, is_unique, tag_code, height_m, trunk_cm, age_years, root_ball_kg,
       requirements_he, rev)
     VALUES (@slug, @kind, @category_slug, @name_he, @description_he, @ai_notes_he, @photos, @availability, @starred, @sort,
       @promo_percent, @promo_ends_on, @spec_lines, @species_latin, @is_unique, @tag_code, @height_m, @trunk_cm, @age_years,
       @root_ball_kg, @requirements_he, 1)`,
  );
  const updateItemRow = db.prepare(
    `UPDATE items SET kind = @kind, category_slug = @category_slug, name_he = @name_he, description_he = @description_he,
       ai_notes_he = @ai_notes_he, photos = @photos, availability = @availability, starred = @starred, sort = @sort,
       promo_percent = @promo_percent, promo_ends_on = @promo_ends_on, spec_lines = @spec_lines, species_latin = @species_latin,
       is_unique = @is_unique, tag_code = @tag_code, height_m = @height_m, trunk_cm = @trunk_cm, age_years = @age_years,
       root_ball_kg = @root_ball_kg, requirements_he = @requirements_he, rev = rev + 1
     WHERE slug = @slug AND rev = @rev`,
  );
  const deleteOptions = db.prepare("DELETE FROM item_options WHERE item_slug = ?");
  const insertOption = db.prepare(
    "INSERT INTO item_options (item_slug, id, label_he, spec_he, price, sort) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const setStarRow = db.prepare("UPDATE items SET starred = ?, rev = rev + 1 WHERE slug = ?");
  const setAvailabilityRow = db.prepare("UPDATE items SET availability = ?, rev = rev + 1 WHERE slug = ?");
  const setPromoRow = db.prepare("UPDATE items SET promo_percent = ?, promo_ends_on = ?, rev = rev + 1 WHERE slug = ?");
  const setOptionPriceRow = db.prepare("UPDATE item_options SET price = ? WHERE item_slug = ? AND id = ?");
  const bumpRev = db.prepare("UPDATE items SET rev = rev + 1 WHERE slug = ?");
  const deleteItemRow = db.prepare("DELETE FROM items WHERE slug = ?");
  const selectCategories = db.prepare<[], CategoryRow>("SELECT * FROM categories ORDER BY sort, name_he");
  const selectCategory = db.prepare<[string], CategoryRow>("SELECT * FROM categories WHERE slug = ?");
  const countInCategory = db.prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM items WHERE category_slug = ?");
  const upsertCategoryRow = db.prepare(
    `INSERT INTO categories (slug, name_he, kind, intro_he, sort, system) VALUES (@slug, @name_he, @kind, @intro_he, @sort, @system)
     ON CONFLICT(slug) DO UPDATE SET name_he = excluded.name_he, kind = excluded.kind, intro_he = excluded.intro_he,
       sort = excluded.sort, system = excluded.system`,
  );
  const deleteCategoryRow = db.prepare("DELETE FROM categories WHERE slug = ?");
  const renameCategoryRow = db.prepare("UPDATE categories SET slug = ? WHERE slug = ?");
  const setCategorySort = db.prepare("UPDATE categories SET sort = ? WHERE slug = ?");

  const getItem = (slug: string): CatalogItem | undefined => {
    const row = selectItem.get(slug);
    return row ? toItem(row, selectOptions.all(slug).map(toOption)) : undefined;
  };
  const mustGet = (slug: string): CatalogItem => {
    const item = getItem(slug);
    if (!item) throw new NotFoundError(`item "${slug}"`);
    return item;
  };
  const writeOptions = (slug: string, options: ItemOption[]) => {
    deleteOptions.run(slug);
    for (const o of options) insertOption.run(slug, o.id, o.labelHe, o.specHe, o.price, o.sort);
  };
  const changed = (result: { changes: number }, slug: string) => {
    if (result.changes === 0) throw new NotFoundError(`item "${slug}"`);
    return mustGet(slug);
  };

  return {
    listItems() {
      const bySlug = new Map<string, ItemOption[]>();
      for (const r of selectAllOptions.all()) {
        const list = bySlug.get(r.item_slug) ?? [];
        list.push(toOption(r));
        bySlug.set(r.item_slug, list);
      }
      return selectItems.all().map((row) => toItem(row, bySlug.get(row.slug) ?? []));
    },
    getItem,
    insertItem: db.transaction((item: Omit<CatalogItem, "rev">) => {
      insertItemRow.run(itemParams(item));
      writeOptions(item.slug, item.options);
      return mustGet(item.slug);
    }),
    updateItem: db.transaction((item: CatalogItem) => {
      const result = updateItemRow.run({ ...itemParams(item), rev: item.rev });
      if (result.changes === 0) {
        if (!selectItem.get(item.slug)) throw new NotFoundError(`item "${item.slug}"`);
        throw new ItemConflictError(item.slug);
      }
      writeOptions(item.slug, item.options);
      return mustGet(item.slug);
    }),
    setStar: (slug, starred) => changed(setStarRow.run(starred ? 1 : 0, slug), slug),
    setAvailability: (slug, availability) => changed(setAvailabilityRow.run(availability, slug), slug),
    setPromo: (slug, promo) =>
      changed(setPromoRow.run(promo?.percent ?? null, promo?.endsOn ?? null, slug), slug),
    setOptionPrice: db.transaction((slug: string, optionId: string, price: number | null) => {
      if (setOptionPriceRow.run(price, slug, optionId).changes === 0) {
        throw new NotFoundError(`option "${optionId}" of "${slug}"`);
      }
      return changed(bumpRev.run(slug), slug);
    }),
    deleteItem(slug) {
      deleteItemRow.run(slug);
    },
    listCategories: () => selectCategories.all().map(toCategory),
    getCategory(slug) {
      const row = selectCategory.get(slug);
      return row ? toCategory(row) : undefined;
    },
    upsertCategory: db.transaction((c: Category) => {
      const current = selectCategory.get(c.slug);
      if (current && current.kind !== c.kind && countInCategory.get(c.slug)!.n > 0) {
        throw new CategoryInUseError(c.slug);
      }
      upsertCategoryRow.run({
        slug: c.slug,
        name_he: c.nameHe,
        kind: c.kind,
        intro_he: c.introHe,
        sort: c.sort,
        system: null, // column kept for old files; the built-in category was retired (schema v3)
      });
    }),
    // explicit check: SQLite reports an ON DELETE RESTRICT violation with a
    // generic constraint code; the FK stays as the backstop
    deleteCategory: db.transaction((slug: string) => {
      if (countInCategory.get(slug)!.n > 0) throw new CategoryInUseError(slug);
      deleteCategoryRow.run(slug);
    }),
    reorderCategories: db.transaction((slugs: string[]) => {
      slugs.forEach((slug, i) => setCategorySort.run(i, slug));
    }),
    updateCategory: db.transaction((from: string, c: Category) => {
      if (from !== c.slug && renameCategoryRow.run(c.slug, from).changes === 0) {
        throw new NotFoundError(`category ${from}`);
      }
      const current = selectCategory.get(c.slug);
      if (current && current.kind !== c.kind && countInCategory.get(c.slug)!.n > 0) {
        throw new CategoryInUseError(c.slug); // rolls the rename back too
      }
      upsertCategoryRow.run({
        slug: c.slug,
        name_he: c.nameHe,
        kind: c.kind,
        intro_he: c.introHe,
        sort: c.sort,
        system: null,
      });
    }),
    renameCategory: db.transaction((from: string, to: string) => {
      // a taken target slug fails on the primary key; items follow by cascade
      if (renameCategoryRow.run(to, from).changes === 0) throw new NotFoundError(`category ${from}`);
    }),
  };
}
