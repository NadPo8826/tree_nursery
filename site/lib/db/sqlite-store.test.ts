import { describe, expect, it } from "vitest";
import { createSqliteRepo, createSyncStore } from "@/lib/db/sqlite-store";
import { tempDataDirs } from "@/lib/testing/temp-db";
import type { Lead, Reminder } from "@/lib/db/store";
import { CategoryInUseError, ItemConflictError } from "@/lib/db/items";
import { makeItem } from "@/lib/testing/fixtures";

const t = tempDataDirs();
const store = () => createSyncStore(t.db());

const lead = (id: string, createdAt: string): Lead => ({
  id, createdAt, name: "דנה", phone: "0501234567", message: "", interest: "", items: [],
  channel: "form", sourcePage: "/", isPro: false, status: "new",
});
const reminder = (id: string, dueAt: string): Reminder => ({
  id, createdAt: dueAt, dueAt, noteHe: id, done: false,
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

describe("lead list: tabs, archive, pages", () => {
  const at = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString();
  it("pages newest first within a tab, keeps finished leads in the archive, counts each tab", () => {
    const s = store();
    for (let i = 0; i < 5; i++) s.addLead({ ...lead(`q${i}`, at(i)), channel: "rfq" });
    s.addLead({ ...lead("v", at(10)), topic: "visit" });
    s.addLead({ ...lead("p", at(11)), isPro: true });
    s.setLeadStatus("q0", "planted");
    s.setLeadStatus("v", "irrelevant");

    const first = s.listLeadsPage({ view: "active", kind: "quote", page: 1, pageSize: 3 });
    expect(first.total).toBe(4);
    expect(first.leads.map((l) => l.id)).toEqual(["q4", "q3", "q2"]);
    expect(s.listLeadsPage({ view: "active", kind: "quote", page: 2, pageSize: 3 }).leads.map((l) => l.id)).toEqual(["q1"]);
    expect(s.listLeadsPage({ view: "active", page: 1, pageSize: 10 }).leads.map((l) => l.id)).toEqual(["p", "q4", "q3", "q2", "q1"]);
    expect(s.listLeadsPage({ view: "archive", page: 1, pageSize: 10 }).leads.map((l) => l.id)).toEqual(["v", "q0"]);

    expect(s.leadCounts()).toEqual({
      active: { all: 5, quote: 4, visit: 0, callback: 0, question: 0, pro: 1, other: 0 },
      archive: 2,
    });
  });

  it("closing stamps closedAt; reopening brings the lead back", () => {
    const s = store();
    s.addLead(lead("a", at(0)));
    s.setLeadStatus("a", "planted");
    expect(s.getLeads()[0].closedAt).toBeDefined();
    s.setLeadStatus("a", "contacted");
    expect(s.getLeads()[0].closedAt).toBeUndefined();
    expect(s.leadCounts().archive).toBe(0);
  });

  it("erases details of leads finished before the cutoff — once, and only those", () => {
    const s = store();
    s.addLead({ ...lead("old", "2023-01-01T00:00:00.000Z"), status: "planted", closedAt: "2024-01-01T00:00:00.000Z" });
    s.addLead({ ...lead("legacy", "2023-06-01T00:00:00.000Z"), status: "irrelevant" }); // closed before closedAt existed
    s.addLead({ ...lead("recent", "2025-06-01T00:00:00.000Z"), status: "planted", closedAt: "2026-06-01T00:00:00.000Z" });
    s.addLead({ ...lead("open", "2022-01-01T00:00:00.000Z"), status: "contacted" });
    expect(s.anonymizeClosedLeads("2024-10-02T00:00:00.000Z", "2026-10-02T03:00:00.000Z")).toBe(2);
    const byId = Object.fromEntries(s.getLeads().map((l) => [l.id, l]));
    expect(byId.old).toMatchObject({ name: "", phone: "", anonymizedAt: "2026-10-02T03:00:00.000Z" });
    expect(byId.legacy.name).toBe("");
    expect(byId.recent.name).toBe("דנה");
    expect(byId.open.name).toBe("דנה");
    expect(s.anonymizeClosedLeads("2024-10-02T00:00:00.000Z", "2026-10-03T03:00:00.000Z")).toBe(0);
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
    s.upsertCategory({ slug: "צל-ונוי", nameHe: "צל ונוי", kind: "tree", introHe: "", sort: 0 });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { rev: _r, ...carob } = makeItem({ slug: "carob", nameHe: "חרוב מצוי" });
    s.insertItem(carob);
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

describe("lead pages: bounds", () => {
  it("any page number lands on a real page", () => {
    const s = store();
    for (let i = 0; i < 3; i++) s.addLead(lead(`l${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toISOString()));
    const ask = (page: number) => s.listLeadsPage({ view: "active", page, pageSize: 2 });
    expect(ask(Infinity)).toMatchObject({ page: 2, pages: 2, total: 3 });
    expect(ask(1e300).page).toBe(2);
    expect(ask(NaN)).toMatchObject({ page: 1 });
    expect(ask(0).page).toBe(1);
    expect(ask(9).leads.map((l) => l.id)).toEqual(["l0"]); // past the end → the last page, not an empty one
    expect(s.listLeadsPage({ view: "archive", page: 5, pageSize: 2 })).toMatchObject({ page: 1, pages: 1, leads: [] });
  });
});

describe("retention: robustness", () => {
  it("a damaged row doesn't stop the others, and a quote added after the erase is erased next time", () => {
    const s = store();
    const db = t.db();
    const s2 = createSyncStore(db);
    s2.addLead({ ...lead("ok", "2023-01-01T00:00:00.000Z"), status: "planted", closedAt: "2024-01-01T00:00:00.000Z" });
    db.prepare("INSERT INTO leads (id, created_at, status, kind, json) VALUES ('bad', '2023-01-01', 'planted', 'other', '{broken')").run();
    expect(s2.anonymizeClosedLeads("2024-10-02T00:00:00.000Z", "2026-10-02T03:00:00.000Z")).toBe(1);
    s2.appendLeadQuote("ok", { at: "2026-10-03T00:00:00.000Z", body: "שלום דנה", via: "telegram" });
    expect(s2.anonymizeClosedLeads("2024-10-02T00:00:00.000Z", "2026-10-04T03:00:00.000Z")).toBe(1);
    const okRow = db.prepare("SELECT json FROM leads WHERE id = 'ok'").get() as { json: string };
    expect(JSON.parse(okRow.json).quotesSent.map((q: { body: string }) => q.body)).toEqual([""]);
    expect(s2.anonymizeClosedLeads("2024-10-02T00:00:00.000Z", "2026-10-05T03:00:00.000Z")).toBe(0);
    void s;
  });
});
