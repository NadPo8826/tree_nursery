import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { migrateJsonFile } from "@/lib/db/migrate-json";
import { openDatabase } from "@/lib/db/sqlite";
import { createSyncStore } from "@/lib/db/sqlite-store";
import { createItemRepo } from "@/lib/db/items";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

const fixture = {
  trees: [
    { slug: "ancient-olive-214", code: "214", nameHe: "זית סורי עתיק", speciesLatin: "Olea europaea", categoryHe: "עצי זית",
      storyHe: "סיפור", aiNotesHe: "", heightM: 4.2, trunkDiameterCm: 75, ageYears: 100, price: 24000,
      priceMode: "from", availability: "available", saleType: "unique", featured: true, photos: ["/uploads/olive.jpg"] },
    { slug: "judas-tree", code: "371", nameHe: "כליל‮ החורש", speciesLatin: "", categoryHe: "עצי נוי",
      storyHe: "", aiNotesHe: "", heightM: 0, trunkDiameterCm: 0, ageYears: 0, price: 3900, promoPrice: 3200,
      priceMode: "from", availability: "sold", saleType: "stock", featured: false, photos: ["https://evil.example/x.jpg"] },
    { slug: "secret-price", code: "500", nameHe: "מחיר מוסתר", speciesLatin: "", categoryHe: "עצי נוי",
      storyHe: "", aiNotesHe: "", heightM: 0, trunkDiameterCm: 0, ageYears: 0, price: 9000,
      priceMode: "hidden", availability: "sold", saleType: "unique", featured: false, photos: [] },
  ],
  leads: [
    { id: "l1", createdAt: "2026-09-26T16:42:00Z", name: "נדב", phone: "0507873203", message: "", interest: "",
      items: [{ treeSlug: "pomegranate", treeName: "רימון מובחר", qtyRange: "3" }], channel: "rfq",
      sourcePage: "/catalog", isPro: false, status: "new" },
  ],
  settings: { phone: "04-1234567" },
  reminders: [{ id: "r1", createdAt: "x", dueAt: "2026-10-01T00:00:00Z", noteHe: "לחזור", done: false }],
  telegramLog: [{ at: "x", kind: "in", text: "שלום" }],
  analytics: { "2026-10-01": { paths: { "/": 3 }, visitors: ["v1"] } },
};

function writeJson(dir: string, data: unknown) {
  fs.writeFileSync(path.join(dir, "db.json"), typeof data === "string" ? data : JSON.stringify(data));
}

describe("migrateJsonFile", () => {
  it("imports everything, maps catalog rules, cleans text and reports repairs", () => {
    const dir = t.dir();
    writeJson(dir, fixture);
    const result = migrateJsonFile(dir);
    expect(result.status).toBe("migrated");
    expect(result.counts).toMatchObject({ items: 3, leads: 1, reminders: 1 });
    expect(result.report.join("\n")).toMatch(/judas-tree/);

    const db = t.track(openDatabase(dir, { mustExist: true }));
    const items = createItemRepo(db);
    expect(items.listCategories().map((c) => c.nameHe)).not.toContain("דיירים ותיקים"); // no built-in category any more
    expect(items.getItem("ancient-olive-214")).toMatchObject({ unique: true, starred: true, availability: "available", tagCode: "214" });
    const judas = items.getItem("judas-tree")!;
    expect(judas).toMatchObject({ nameHe: "כליל החורש", availability: "sold", promo: { percent: 18 }, photos: [] });
    const hidden = items.getItem("secret-price")!;
    expect(hidden.options[0].price).toBeNull();
    expect(hidden.availability).toBe("hidden");

    const s = createSyncStore(db);
    expect(s.getSettings().phone).toBe("04-1234567");
    expect(s.getLeads()[0].items[0]).toEqual({ itemSlug: "pomegranate", itemName: "רימון מובחר", legacyQty: "3", legacy: true });
    expect(s.getTelegramLog()).toHaveLength(1);
    expect(s.getAnalytics()["2026-10-01"].paths["/"]).toBe(3);

    expect(fs.existsSync(path.join(dir, "db.json"))).toBe(false);
    expect(fs.readdirSync(path.join(dir, "backups")).some((f) => f.startsWith("db.json.migrated-"))).toBe(true);
  });

  it("migrates an old db.json that lacks whole collections, using defaults", () => {
    const dir = t.dir();
    writeJson(dir, { trees: [], leads: [] });
    const result = migrateJsonFile(dir);
    expect(result.status).toBe("migrated");
    const s = createSyncStore(t.track(openDatabase(dir, { mustExist: true })));
    expect(s.getQuotes().length).toBeGreaterThan(0); // seed testimonials, as the file store did
    expect(s.getClients()).toEqual([]);
    expect(s.getSettings().showPrices).toBe(true);
  });

  it("aborts on corrupt JSON and leaves db.json untouched with no DB created", () => {
    const dir = t.dir();
    writeJson(dir, "{ not json");
    expect(() => migrateJsonFile(dir)).toThrow();
    expect(fs.readFileSync(path.join(dir, "db.json"), "utf8")).toBe("{ not json");
    expect(fs.existsSync(path.join(dir, "nursery.db"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "nursery.db.tmp"))).toBe(false);
  });

  it("is a no-op once migrated, a no-op without db.json, and refuses to run twice at once", () => {
    const dir = t.dir();
    expect(migrateJsonFile(dir).status).toBe("nothing-to-migrate");
    writeJson(dir, fixture);
    fs.writeFileSync(path.join(dir, "migrate.lock"), "");
    expect(() => migrateJsonFile(dir)).toThrow(/already running/);
    fs.rmSync(path.join(dir, "migrate.lock"));
    expect(migrateJsonFile(dir).status).toBe("migrated");
    expect(migrateJsonFile(dir).status).toBe("already-migrated");
  });
});

describe("migration repairs and reports instead of dropping", () => {
  it("repairs out-of-range fields, keeps every tree, reports precisely and saves the report", () => {
    const dir = t.dir();
    const longCategory = "קטגוריה ארוכה מאוד מאוד מאוד מאוד מאוד מאוד שם";
    writeJson(dir, {
      trees: [
        { ...fixture.trees[0], slug: "a1", code: "214/1", heightM: 450, price: 6_000_000, promoPrice: undefined, categoryHe: longCategory },
        { ...fixture.trees[0], slug: "a2", code: "215", categoryHe: longCategory.replace("ארוכה", "ארוכה‮") },
        { ...fixture.trees[1], slug: "p1", nameHe: "כליל", price: 3900, promoPrice: 500 },
        { ...fixture.trees[1], slug: "p2", nameHe: "כליל", price: 3500, promoPrice: 2990, photos: [] },
      ],
      leads: [{ ...fixture.leads[0], name: "נ‮דב", items: [{ treeSlug: "x", treeName: "רימ‮ון", qtyRange: "1" }] }],
    });
    const result = migrateJsonFile(dir);
    expect(result.counts?.items).toBe(4);
    const report = result.report.join("\n");
    expect(report).toMatch(/a1: מספר עץ לא תקין/);
    expect(report).toMatch(/a1: גובה .*הוסר/);
    expect(report).toMatch(/a1: מחיר .*הוסר/);
    expect(report).toMatch(/p1: מבצע הוסר/);
    expect(report).toMatch(/p2: מחיר המבצע עוגל מ־2,990 ל־2,980/);
    expect(report).toMatch(/פנייה l1: name נוקה מתווים נסתרים/);
    expect(report).toMatch(/פנייה l1: items\[0\]\.treeName נוקה מתווים נסתרים/);
    expect(report).toMatch(/קטגוריה .* נוקתה מתווים נסתרים/);
    expect(report).not.toMatch(/a2: nameHe/); // clean text is not reported

    const db = t.track(openDatabase(dir, { mustExist: true }));
    const items = createItemRepo(db);
    expect(items.getItem("a1")).toMatchObject({ tagCode: "", heightM: undefined });
    expect(items.getItem("a1")!.options[0].price).toBeNull();
    expect(items.listCategories().every((c) => c.slug.length <= 50)).toBe(true);
    const lead = createSyncStore(db).getLeads()[0];
    expect(lead.name).toBe("נדב");
    expect(lead.items[0].itemName).toBe("רימון");

    const files = fs.readdirSync(path.join(dir, "backups"));
    const reportFile = files.find((f) => f.startsWith("migration-report-"));
    expect(reportFile).toBeDefined();
    expect(fs.readFileSync(path.join(dir, "backups", reportFile!), "utf8")).toMatch(/p1: מבצע הוסר/);
  });

  it.skipIf(process.platform === "win32")("creates the DB, backups dir and moved db.json readable by the owner only", () => {
    const dir = t.dir();
    writeJson(dir, fixture);
    migrateJsonFile(dir);
    const mode = (p: string) => fs.statSync(path.join(dir, p)).mode & 0o077;
    expect(mode("nursery.db")).toBe(0);
    expect(mode("backups")).toBe(0);
    const moved = fs.readdirSync(path.join(dir, "backups")).find((f) => f.startsWith("db.json.migrated-"))!;
    expect(mode(path.join("backups", moved))).toBe(0);
  });
});
