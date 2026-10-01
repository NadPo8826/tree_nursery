import { describe, expect, it } from "vitest";
import { createSqliteRepo, createSyncStore } from "@/lib/db/sqlite-store";
import { tempDataDirs } from "@/lib/testing/temp-db";
import type { Lead, Reminder } from "@/lib/db/store";
import type { Tree } from "@/lib/types";
import { CategoryInUseError, ItemConflictError } from "@/lib/db/items";
import { makeItem } from "@/lib/testing/fixtures";

const t = tempDataDirs();
const store = () => createSyncStore(t.db());

const tree: Tree = {
  slug: "carob", code: "052", nameHe: "חרוב מצוי", speciesLatin: "Ceratonia siliqua", categoryHe: "צל ונוי",
  storyHe: "צל רחב", aiNotesHe: "", heightM: 4.8, trunkDiameterCm: 45, ageYears: 30, price: 7800,
  priceMode: "from", availability: "available", saleType: "unique", featured: true, photos: [],
};
const lead = (id: string, createdAt: string): Lead => ({
  id, createdAt, name: "דנה", phone: "0501234567", message: "", interest: "", items: [],
  channel: "form", sourcePage: "/", isPro: false, status: "new",
});
const reminder = (id: string, dueAt: string): Reminder => ({
  id, createdAt: dueAt, dueAt, noteHe: id, done: false,
});

describe("trees through the adapter", () => {
  it("creates the category on first use and reads the tree back", () => {
    const s = store();
    s.upsertTree(tree);
    expect(s.getTree("carob")).toMatchObject({ nameHe: "חרוב מצוי", categoryHe: "צל ונוי", featured: true });
    s.upsertTree({ ...tree, nameHe: "חרוב ענק" });
    expect(s.getTrees()).toHaveLength(1);
    expect(s.getTrees()[0].nameHe).toBe("חרוב ענק");
    s.deleteTree("carob");
    expect(s.getTrees()).toEqual([]);
  });
});

describe("leads", () => {
  it("lists newest first and updates status and quotes per row", () => {
    const s = store();
    s.addLead(lead("a", "2026-10-01T10:00:00Z"));
    s.addLead(lead("b", "2026-10-02T10:00:00Z"));
    s.setLeadStatus("a", "contacted");
    s.appendLeadQuote("a", { at: "2026-10-03T10:00:00Z", body: "הצעה", via: "telegram" });
    const [b, a] = s.getLeads();
    expect(b.id).toBe("b");
    expect(a).toMatchObject({ status: "contacted", quotesSent: [{ body: "הצעה" }] });
    s.deleteLead("a");
    expect(s.getLeads().map((l) => l.id)).toEqual(["b"]);
  });
});

describe("reminders", () => {
  it("a reminder added while due ones are being marked done is kept", () => {
    const s = store();
    s.addReminder(reminder("due", "2026-10-01T08:00:00Z"));
    const due = s.getReminders().filter((r) => !r.done); // cron reads
    s.addReminder(reminder("new", "2026-10-09T08:00:00Z")); // bot adds meanwhile
    s.markRemindersDone(due.map((r) => r.id)); // cron writes back
    expect(s.getReminders().map((r) => [r.id, r.done])).toEqual([["due", true], ["new", false]]);
  });
});

describe("documents and lists", () => {
  it("settings fall back to defaults and keep saved values", () => {
    const s = store();
    expect(s.getSettings().showPrices).toBe(true);
    s.saveSettings({ ...s.getSettings(), phone: "04-1111111" });
    expect(s.getSettings().phone).toBe("04-1111111");
    expect(s.getSettings().aiPrompts.secretarySystem).toBe("");
  });
  it("guides keep insertion order across updates", () => {
    const s = store();
    const g = { slug: "g1", titleHe: "א", categoryHe: "", minutes: 3, excerptHe: "", bodyMd: "", published: true };
    s.upsertGuide(g);
    s.upsertGuide({ ...g, slug: "g2" });
    s.upsertGuide({ ...g, titleHe: "עודכן" });
    expect(s.getGuides().map((x) => [x.slug, x.titleHe])).toEqual([["g1", "עודכן"], ["g2", "א"]]);
  });
  it("clients and testimonials are replaced in order", () => {
    const s = store();
    s.saveClients([{ id: "c2", nameHe: "ב", logoUrl: "" }, { id: "c1", nameHe: "א", logoUrl: "" }]);
    expect(s.getClients().map((c) => c.id)).toEqual(["c2", "c1"]);
    s.saveQuotes([{ id: "q1", textHe: "טוב", citeHe: "דנה", published: true }]);
    expect(s.getQuotes()).toHaveLength(1);
  });
  it("AI feedback counts votes per key", () => {
    const s = store();
    s.addAiFeedbackVote("k", "up");
    s.addAiFeedbackVote("k", "up");
    s.addAiFeedbackVote("k", "down");
    expect(s.getAiFeedback()).toEqual({ k: { up: 2, down: 1 } });
  });
});

describe("telegram", () => {
  it("keeps the last 300 log entries and the last 30 convo turns", () => {
    const s = store();
    for (let i = 0; i < 305; i++) s.appendTelegramLog({ at: String(i), kind: "in", text: `m${i}` });
    const log = s.getTelegramLog();
    expect(log).toHaveLength(300);
    expect(log[0].text).toBe("m5");
    const turns = Array.from({ length: 35 }, (_, i) => ({ role: "user" as const, content: String(i), at: "" }));
    s.saveTelegramConvo("42", turns);
    expect(s.getTelegramConvo("42")).toHaveLength(30);
    expect(s.getTelegramConvo("nobody")).toEqual([]);
  });
});

describe("analytics", () => {
  it("merges batches, caps paths per day and keeps 90 days", () => {
    const s = store();
    s.trackPageviews({ day: "2026-10-01", paths: { "/": 2 }, visitors: ["v1"] });
    s.trackPageviews({ day: "2026-10-01", paths: { "/": 1, "/catalog": 1 }, visitors: ["v1", "v2"] });
    expect(s.getAnalytics()["2026-10-01"]).toEqual({ paths: { "/": 3, "/catalog": 1 }, visitors: ["v1", "v2"] });
    const many = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`/p${i}`, 1]));
    s.trackPageviews({ day: "2026-10-02", paths: many, visitors: [] });
    expect(Object.keys(s.getAnalytics()["2026-10-02"].paths)).toHaveLength(300);
    for (let d = 0; d < 95; d++) {
      const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
      s.trackPageviews({ day, paths: { "/": 1 }, visitors: [] });
    }
    expect(Object.keys(s.getAnalytics())).toHaveLength(90);
  });
});

describe("createSqliteRepo", () => {
  it("exposes the same methods asynchronously", async () => {
    const repo = createSqliteRepo(t.db());
    await repo.addLead(lead("x", "2026-10-01T00:00:00Z"));
    expect((await repo.getLeads()).map((l) => l.id)).toEqual(["x"]);
  });
});

describe("catalog reads", () => {
  it("lists items and categories in display order", () => {
    const s = store();
    s.upsertTree(tree);
    expect(s.getItems().map((i) => i.slug)).toEqual(["carob"]);
    expect(s.getItem("carob")?.categorySlug).toBe("צל-ונוי");
    expect(s.getItem("nope")).toBeUndefined();
    expect(s.getCategories().map((c) => c.slug)).toContain("צל-ונוי");
  });
});

describe("catalog writes", () => {
  it("inserts, updates with rev, toggles and deletes through the store", () => {
    const s = store();
    s.upsertCategory({ slug: "השקיה", nameHe: "השקיה", kind: "product", introHe: "", sort: 0 });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rev: _r, ...draft } = makeItem({ slug: "drip", kind: "product", categorySlug: "השקיה" });
    const saved = s.insertItem(draft);
    expect(saved.rev).toBe(1);
    expect(s.updateItem({ ...saved, nameHe: "ערכת טפטוף" }).rev).toBe(2);
    expect(() => s.updateItem({ ...saved, nameHe: "ישן" })).toThrow(ItemConflictError);
    expect(s.setItemStar("drip", true).starred).toBe(true);
    expect(s.setItemAvailability("drip", "sold").availability).toBe("sold");
    expect(s.setItemPromo("drip", { percent: 15 }).promo).toEqual({ percent: 15 });
    expect(() => s.deleteCategory("השקיה")).toThrow(CategoryInUseError);
    s.deleteItem("drip");
    s.deleteCategory("השקיה");
    expect(s.getCategories().map((c) => c.slug)).not.toContain("השקיה");
  });
});
