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
    expect(items.getCategory("דיירים-ותיקים")?.system).toBe("veterans");
    expect(items.getItem("ancient-olive-214")).toMatchObject({ unique: true, starred: true, availability: "available", tagCode: "214" });
    const judas = items.getItem("judas-tree")!;
    expect(judas).toMatchObject({ nameHe: "כליל החורש", availability: "sold", promo: { percent: 18 }, photos: [] });
    const hidden = items.getItem("secret-price")!;
    expect(hidden.options[0].price).toBeNull();
    expect(hidden.availability).toBe("hidden");

    const s = createSyncStore(db);
    expect(s.getSettings().phone).toBe("04-1234567");
    expect(s.getLeads()[0].items[0]).toEqual({ treeSlug: "pomegranate", treeName: "רימון מובחר", qtyRange: "3" });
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
