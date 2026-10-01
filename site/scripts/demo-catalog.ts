/**
 * Demo catalog for trying the store look locally — NOT for production.
 *
 *   npx tsx scripts/demo-catalog.ts add      adds ~10 items per tree category + product categories
 *   npx tsx scripts/demo-catalog.ts remove   removes every demo item and the demo categories
 *
 * Demo items all have slugs starting with "demo-". Photos reuse the site's
 * existing demo pictures (trees); products show the placeholder art.
 */
import { loadEnvConfig } from "@next/env";
import { israelToday } from "@/lib/catalog";
import { validateItem } from "@/lib/catalog-validate";
import { addDays } from "@/lib/catalog-validate";
import { dataDir } from "@/lib/db/data-dir";
import { createSqliteRepo } from "@/lib/db/sqlite-store";
import { openDatabase } from "@/lib/db/sqlite";
import type { CatalogItem, Category, ItemOption } from "@/lib/types";

loadEnvConfig(process.cwd(), true);

type Size = [label: string, spec: string, price: number | null];
interface Demo {
  slug: string;
  name: string;
  latin?: string;
  desc: string;
  notes?: string;
  sizes: Size[];
  photo?: string;
  unique?: { tag: string; height: number; trunk: number; age: number };
  promo?: { percent: number; days?: number };
  star?: boolean;
  sold?: boolean;
  spec?: [string, string][];
}

const S = (small: number, medium: number, large: number | null, sp = ["1.5–2 מ׳ · גוש 40 ל׳", "2.5–3 מ׳ · גוש 100 ל׳", "3.5–4 מ׳ · גוש 300 ל׳"]): Size[] => [
  ["קטן", sp[0], small],
  ["בינוני", sp[1], medium],
  ["גדול", sp[2], large],
];

const TREE_CATEGORIES: Record<string, Demo[]> = {
  "עצי-זית": [
    { slug: "demo-olive-nabali", name: "זית נבאלי", latin: "Olea europaea 'Nabali'", desc: "הזן המקומי הוותיק — עמיד, חסכוני במים, ומניב שמן מצוין.", sizes: S(1900, 3400, 6800), photo: "/uploads/aerial_olives.jpg" },
    { slug: "demo-olive-barnea", name: "זית ברנע", latin: "Olea europaea 'Barnea'", desc: "צומח זקוף ומסודר, מתאים לשורה לאורך שביל.", sizes: S(1700, 3100, 6200), photo: "/uploads/olive_vouves.jpg", promo: { percent: 15, days: 20 } },
    { slug: "demo-olive-manzanillo", name: "זית מנזנילו", latin: "Olea europaea 'Manzanillo'", desc: "נוף רחב ועגול, פרי למאכל. נראה טוב גם כעץ בודד בחצר.", sizes: S(2100, 3700, null) },
    { slug: "demo-olive-arbequina", name: "זית ארבקינה", latin: "Olea europaea 'Arbequina'", desc: "קומפקטי וצפוף — מתאים לגינות קטנות ולעציצים גדולים.", sizes: S(1500, 2600, 4900), photo: "/uploads/aerial_olives.jpg" },
    { slug: "demo-olive-multitrunk", name: "זית רב-גזעי", latin: "Olea europaea", desc: "כמה גזעים מתפתלים מבסיס אחד — פסל חי.", sizes: [["", "גובה 3.5 מ׳ · 4 גזעים", 14500]], photo: "/uploads/olive_vouves.jpg", star: true },
    { slug: "demo-olive-galilee-156", name: "זית עתיק מהגליל", latin: "Olea europaea", desc: "הועתק בזהירות מכרם נטוש בגליל המערבי. גזע חלול ומרשים, נוף מלא.", sizes: [["", "", 38000]], photo: "/uploads/olive_vouves.jpg", unique: { tag: "156", height: 5.5, trunk: 110, age: 250 } },
    { slug: "demo-olive-souri-301", name: "זית סורי ותיק", latin: "Olea europaea 'Souri'", desc: "עץ מטע בן כמה דורות, עם גזע עבה וקליפה מחורצת.", sizes: [["", "", 21000]], photo: "/uploads/aerial_olives.jpg", unique: { tag: "301", height: 4.6, trunk: 80, age: 120 }, promo: { percent: 10 } },
    { slug: "demo-olive-koroneiki", name: "זית קורוניקי", latin: "Olea europaea 'Koroneiki'", desc: "זן יווני עם פרי קטן ושמן ארומטי.", sizes: S(1800, 3200, 6400), sold: true },
    { slug: "demo-olive-picual", name: "זית פיקואל", latin: "Olea europaea 'Picual'", desc: "עמיד לקור ומהיר קליטה.", sizes: S(1700, 3000, 5900) },
  ],
  "עצי-צל": [
    { slug: "demo-sycamore-fig", name: "פיקוס השקמה", latin: "Ficus sycomorus", desc: "עץ צל מקומי ענק, נוף רחב שמכסה חצר שלמה.", sizes: S(2400, 4800, 9800), photo: "/uploads/oak.jpg", star: true },
    { slug: "demo-tabor-oak", name: "אלון התבור", latin: "Quercus ithaburensis", desc: "אלון ארץ-ישראלי עם בלוטים גדולים ונוף מתפרש.", sizes: S(2900, 5600, 11500), photo: "/uploads/oak.jpg" },
    { slug: "demo-atlantic-pistachio", name: "אלה אטלנטית", latin: "Pistacia atlantica", desc: "עמידה ליובש, מאריכה ימים, צבעי סתיו אדמדמים.", sizes: S(2600, 5200, null), photo: "/uploads/carob.jpg", promo: { percent: 12, days: 10 } },
    { slug: "demo-tipu-tree", name: "טיפואנה (מכנף נאה)", latin: "Tipuana tipu", desc: "צומח מהר, צל מלא בקיץ ופריחה צהובה.", sizes: S(1900, 3600, 7200), photo: "/uploads/carob.jpg" },
    { slug: "demo-plane-tree", name: "דולב מזרחי", latin: "Platanus orientalis", desc: "נשיר, צל קריר בקיץ ושמש בחורף.", sizes: S(2200, 4300, 8900), photo: "/uploads/oak.jpg" },
    { slug: "demo-white-mulberry", name: "תות לבן (ללא פרי)", latin: "Morus alba 'Fruitless'", desc: "צל מהיר בלי לכלוך של פרי על המדרכה.", sizes: S(1500, 2900, 5600), sold: true },
    { slug: "demo-melia", name: "איזדרכת מצויה", latin: "Melia azedarach", desc: "פריחה סגולה ריחנית באביב, צל קל.", sizes: S(1400, 2700, 5200), photo: "/uploads/spring_almond.jpg" },
    { slug: "demo-carob-412", name: "חרוב עתיק", latin: "Ceratonia siliqua", desc: "חרוב בעל גזע כפול ונוף כדורי מושלם.", sizes: [["", "", 16500]], photo: "/uploads/carob.jpg", unique: { tag: "412", height: 5, trunk: 70, age: 80 } },
  ],
  "עצי-נוי": [
    { slug: "demo-jacaranda", name: "סיגלון עלה-מימוזה", latin: "Jacaranda mimosifolia", desc: "פריחה סגולה שמכסה את כל העץ בתחילת הקיץ.", sizes: S(2300, 4400, 8800), photo: "/uploads/cercis.jpg", star: true, promo: { percent: 20, days: 14 } },
    { slug: "demo-flamboyant", name: "צאלון נאה", latin: "Delonix regia", desc: "פריחה אדומה-כתומה בוערת וצורה של מטרייה.", sizes: S(2600, 4900, 9600), photo: "/uploads/cercis.jpg" },
    { slug: "demo-brachychiton", name: "ברכיכיטון אדרי", latin: "Brachychiton acerifolius", desc: "גזע בקבוקי ופריחה אדומה על ענפים חשופים.", sizes: S(2800, 5400, null), photo: "/uploads/spring_almond.jpg" },
    { slug: "demo-coral-tree", name: "אלמוגן רחב-עלים", latin: "Erythrina corallodendron", desc: "פריחת אלמוגים אדומה בסוף החורף.", sizes: S(1900, 3600, 7100) },
    { slug: "demo-crape-myrtle", name: "לגרסטרמיה הודית", latin: "Lagerstroemia indica", desc: "פריחה ורודה ארוכה בקיץ, גזע חלק ומנומר.", sizes: S(1200, 2300, 4500), photo: "/uploads/spring_almond.jpg" },
    { slug: "demo-bauhinia", name: "בוהיניה מגוונת", latin: "Bauhinia variegata", desc: "פרחים דמויי סחלב בוורוד ולבן.", sizes: S(1300, 2500, 4800), photo: "/uploads/cercis.jpg" },
    { slug: "demo-magnolia", name: "מגנוליה גדולת-פרחים", latin: "Magnolia grandiflora", desc: "ירוק-עד מבריק ופרחים לבנים ענקיים וריחניים.", sizes: S(3200, 6100, 12500), photo: "/uploads/spring_almond.jpg" },
    { slug: "demo-tabebuia", name: "טבבויה ורודה", latin: "Handroanthus impetiginosus", desc: "פריחה ורודה עזה על עץ כמעט חסר עלים באביב.", sizes: S(2700, 5100, null), sold: true },
  ],
  "עצי-פרי-והדר": [
    { slug: "demo-lemon", name: "לימון אורקה", latin: "Citrus limon", desc: "מניב כמעט כל השנה. ריח פריחה מטורף.", sizes: S(1300, 2400, 4600), photo: "/uploads/oranges.jpg", promo: { percent: 10, days: 30 } },
    { slug: "demo-grapefruit", name: "אשכולית אדומה", latin: "Citrus × paradisi", desc: "פרי גדול ועסיסי בחורף.", sizes: S(1400, 2600, 4900), photo: "/uploads/oranges.jpg" },
    { slug: "demo-clementine", name: "קלמנטינה אור", latin: "Citrus reticulata 'Or'", desc: "קלה לקילוף, מתוקה, בלי גרעינים.", sizes: S(1300, 2500, null), photo: "/uploads/oranges.jpg", star: true },
    { slug: "demo-fig", name: "תאנה בוגרת", latin: "Ficus carica", desc: "תאנה עם נוף רחב, פרי כבר בקיץ הראשון.", sizes: S(1600, 3100, 6000), photo: "/uploads/pomegranate.jpg" },
    { slug: "demo-avocado", name: "אבוקדו האס", latin: "Persea americana 'Hass'", desc: "העץ שכולם רוצים בחצר — צריך מקום ומים.", sizes: S(1800, 3500, 6900), photo: "/uploads/autumn_road.jpg" },
    { slug: "demo-loquat", name: "שסק יפני", latin: "Eriobotrya japonica", desc: "ירוק-עד, פרי כתום באביב.", sizes: S(1200, 2300, 4400), photo: "/uploads/pomegranate.jpg" },
    { slug: "demo-mango", name: "מנגו מאיה", latin: "Mangifera indica 'Maya'", desc: "זן ישראלי מתוק, מתאים לאזורים חמים.", sizes: S(2100, 3900, null), sold: true },
    { slug: "demo-kumquat", name: "קומקוואט", latin: "Citrus japonica", desc: "עץ קטן ומלא בפרי כתום — גם בעציץ.", sizes: [["עציץ 40 ל׳", "גובה 1.2 מ׳", 690], ["עציץ 100 ל׳", "גובה 1.8 מ׳", 1450]] },
  ],
};

const PRODUCT_CATEGORIES: { category: Category; items: Demo[] }[] = [
  {
    category: { slug: "השקיה", nameHe: "השקיה", kind: "product", introHe: "כל מה שצריך כדי שעץ בוגר ייקלט: טפטוף, ווסתים ומחשבי השקיה.", sort: 10 },
    items: [
      { slug: "demo-drip-kit", name: "ערכת טפטוף לעץ בוגר", desc: "טבעת טפטוף כפולה, מחברים וווסת — מוכנה להתקנה.", sizes: [["קטנה", "טבעת 1 מ׳ · 8 טפטפות", 180], ["גדולה", "טבעת 2 מ׳ · 16 טפטפות", 290]], star: true, spec: [["ספיקה", "4 ל׳/שעה לטפטפת"], ["אחריות", "שנה"]] },
      { slug: "demo-drip-line", name: "צינור טפטוף 16 מ״מ", desc: "צינור עם טפטפות מובנות כל 30 ס״מ.", sizes: [["50 מ׳", "גליל", 145], ["100 מ׳", "גליל", 260]], promo: { percent: 15, days: 21 } },
      { slug: "demo-irrigation-computer", name: "מחשב השקיה לברז", desc: "תכנות פשוט, עד 4 השקיות ביום, סוללה לשנה.", sizes: [["", "", 349]], spec: [["סוללה", "2×AA"], ["תכניות", "4 ביום"]] },
      { slug: "demo-pressure-regulator", name: "ווסת לחץ 3/4", desc: "שומר על לחץ קבוע בקו הטפטוף.", sizes: [["", "", 59]] },
      { slug: "demo-filter", name: "מסנן רשת 3/4", desc: "מונע סתימות בטפטפות.", sizes: [["", "", 75]] },
      { slug: "demo-bubbler", name: "ממטיר גבעול לעצים", desc: "השקיית שוקת סביב הגוש בשנה הראשונה.", sizes: [["זוג", "", 38]], sold: true },
      { slug: "demo-double-tap", name: "ברז גינה כפול", desc: "שתי יציאות — טפטוף וצינור בבת אחת.", sizes: [["", "", 89]] },
      { slug: "demo-moisture-meter", name: "מד לחות קרקע", desc: "יודעים מתי להשקות — בלי לנחש.", sizes: [["", "", null]] },
    ],
  },
  {
    category: { slug: "מצעים-ודשנים", nameHe: "מצעים ודשנים", kind: "product", introHe: "מצע נכון בבור השתילה הוא חצי מהקליטה.", sort: 11 },
    items: [
      { slug: "demo-planting-mix", name: "מצע שתילה לעצים", desc: "תערובת קומפוסט, טוף וכבול — לבור שתילה של עץ בוגר.", sizes: [["שק 50 ל׳", "", 45], ["שק 100 ל׳", "", 79], ["קוב בתפזורת", "", 420]], star: true },
      { slug: "demo-compost", name: "קומפוסט גינה", desc: "קומפוסט בשל לשיפור הקרקע.", sizes: [["שק 50 ל׳", "", 39]] },
      { slug: "demo-osmocote", name: "דשן בשחרור מבוקר", desc: "דישון אחד לשישה חודשים.", sizes: [["1 ק״ג", "", 69], ["5 ק״ג", "", 289]], promo: { percent: 10 } },
      { slug: "demo-citrus-fertilizer", name: "דשן להדרים", desc: "עם ברזל ויסודות קורט — לעלים ירוקים.", sizes: [["1 ק״ג", "", 49]] },
      { slug: "demo-mulch", name: "חיפוי שבבי עץ", desc: "שומר לחות, מונע עשבים ונראה טוב.", sizes: [["שק 70 ל׳", "", 35], ["קוב", "", 290]] },
      { slug: "demo-tuff", name: "טוף גס", desc: "לניקוז בתחתית בור השתילה.", sizes: [["שק 50 ל׳", "", 32]] },
      { slug: "demo-perlite", name: "פרלייט", desc: "מאוורר את המצע בעציצים גדולים.", sizes: [["100 ל׳", "", 75]], sold: true },
    ],
  },
  {
    category: { slug: "אביזרי-שתילה", nameHe: "אביזרי שתילה", kind: "product", introHe: "תמיכה, הגנה ועיגון לעץ בשנים הראשונות.", sort: 12 },
    items: [
      { slug: "demo-tree-stake", name: "סמוך עץ (מקל תמיכה)", desc: "עץ אקליפטוס מטופל, מחודד בקצה.", sizes: [["1.5 מ׳", "", 22], ["2.5 מ׳", "", 34]] },
      { slug: "demo-tree-tie", name: "סרט קשירה גמיש", desc: "לא חונק את הגזע כשהוא מתעבה.", sizes: [["גליל 25 מ׳", "", 29]] },
      { slug: "demo-trunk-guard", name: "מגן גזע", desc: "מגן מפגיעות מכסחת ומכרסמים.", sizes: [["60 ס״מ", "", 18]], promo: { percent: 20, days: 7 } },
      { slug: "demo-root-barrier", name: "מחסום שורשים", desc: "מגן על צנרת ומשטחים משורשים.", sizes: [["גליל 10 מ׳ · גובה 60 ס״מ", "", 320]] },
      { slug: "demo-anchor-kit", name: "ערכת עיגון לגוש", desc: "עיגון תת-קרקעי לעצים גדולים — בלי סמוכים גלויים.", sizes: [["", "לגוש עד 500 ל׳", 390]], star: true },
      { slug: "demo-shade-net", name: "רשת צל לעץ צעיר", desc: "מגינה מכוויות שמש בקיץ הראשון.", sizes: [["", "", null]] },
      { slug: "demo-pruning-saw", name: "מסור גיזום", desc: "להב מתקפל, חיתוך נקי.", sizes: [["", "", 85]] },
    ],
  },
];

function toItem(d: Demo, categorySlug: string, kind: "tree" | "product", sort: number, today: string): Omit<CatalogItem, "rev"> {
  const options: ItemOption[] = d.sizes.map(([label, spec, price], i) => ({
    id: d.sizes.length === 1 ? "main" : ["s", "m", "l", "x"][i],
    labelHe: label,
    specHe: spec,
    price,
    sort: i,
  }));
  return {
    slug: d.slug,
    kind,
    categorySlug,
    nameHe: d.name,
    descriptionHe: d.desc,
    aiNotesHe: d.notes ?? "",
    photos: d.photo ? [d.photo] : [],
    availability: d.sold ? "sold" : "available",
    starred: Boolean(d.star),
    sort,
    options,
    ...(d.promo && { promo: { percent: d.promo.percent, ...(d.promo.days && { endsOn: addDays(today, d.promo.days) }) } }),
    specLines: (d.spec ?? []).map(([k, v]) => ({ k, v })),
    speciesLatin: d.latin ?? "",
    unique: Boolean(d.unique),
    tagCode: d.unique?.tag ?? "",
    ...(d.unique && { heightM: d.unique.height, trunkDiameterCm: d.unique.trunk, ageYears: d.unique.age }),
    requirementsHe: kind === "tree" ? "שמש מלאה · השקיה סדירה בשנה הראשונה" : "",
  };
}

async function main() {
  const mode = process.argv[2];
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
    console.error("Refusing to touch a production database (pass --force if you really mean it).");
    process.exit(1);
  }
  const repo = createSqliteRepo(openDatabase(dataDir(), { mustExist: true }));
  const today = israelToday();
  const existing = await repo.getItems();
  const demo = existing.filter((i) => i.slug.startsWith("demo-"));

  if (mode === "remove") {
    for (const i of demo) await repo.deleteItem(i.slug);
    for (const { category } of PRODUCT_CATEGORIES) {
      const left = (await repo.getItems()).filter((i) => i.categorySlug === category.slug).length;
      const current = (await repo.getCategories()).find((c) => c.slug === category.slug);
      // only categories this script made and nobody edited since (same name and intro)
      const untouched = current && current.nameHe === category.nameHe && current.introHe === category.introHe;
      if (left === 0 && untouched) await repo.deleteCategory(category.slug);
    }
    console.log(`Removed ${demo.length} demo items and the empty demo categories.`);
    return;
  }
  if (mode !== "add") {
    console.log("Usage: npx tsx scripts/demo-catalog.ts add | remove");
    process.exit(1);
  }
  if (demo.length) {
    console.log(`Demo items already present (${demo.length}). Run "remove" first to re-seed.`);
    return;
  }
  const categories = await repo.getCategories();
  let added = 0;
  const problems: string[] = [];
  const insert = async (d: Demo, categorySlug: string, kind: "tree" | "product", sort: number) => {
    const draft = toItem(d, categorySlug, kind, sort, today);
    const checked = validateItem({ ...draft, rev: 1 }, today);
    if (!checked.ok) {
      problems.push(`${d.slug}: ${checked.errors.join("; ")}`);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rev: _rev, ...item } = checked.value;
    await repo.insertItem(item);
    added++;
  };
  for (const [slug, items] of Object.entries(TREE_CATEGORIES)) {
    if (!categories.some((c) => c.slug === slug)) {
      problems.push(`category ${slug} not found — skipped`);
      continue;
    }
    for (const [i, d] of items.entries()) await insert(d, slug, "tree", 10 + i);
  }
  for (const { category, items } of PRODUCT_CATEGORIES) {
    if (!categories.some((c) => c.slug === category.slug)) await repo.upsertCategory(category);
    for (const [i, d] of items.entries()) await insert(d, category.slug, "product", i);
  }
  console.log(`Added ${added} demo items.`);
  for (const p of problems) console.log(`• ${p}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
