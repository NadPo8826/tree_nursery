import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { SCHEMA_SQL, SCHEMA_VERSION } from "@/lib/db/schema";
import { DB_FILE, openDatabase, openForBuild, openMemoryDatabase } from "@/lib/db/sqlite";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

const tables = (db: ReturnType<typeof openMemoryDatabase>) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);

describe("openDatabase", () => {
  it("creates the schema with WAL, foreign keys and the schema version", () => {
    const db = t.db();
    expect(tables(db)).toEqual(expect.arrayContaining(["categories", "items", "item_options", "leads", "docs", "analytics_paths"]));
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });
  it("reopens an existing file without losing data", () => {
    const dir = t.dir();
    const first = openDatabase(dir);
    first.prepare("INSERT INTO docs (key, json) VALUES ('k', '1')").run();
    first.close();
    const again = t.track(openDatabase(dir, { mustExist: true }));
    expect(again.prepare("SELECT json FROM docs WHERE key = 'k'").get()).toEqual({ json: "1" });
  });
  it("refuses to create a file when it must exist or is read-only", () => {
    const dir = t.dir();
    expect(() => openDatabase(dir, { mustExist: true })).toThrow();
    expect(() => openDatabase(dir, { readonly: true })).toThrow();
    expect(fs.existsSync(path.join(dir, DB_FILE))).toBe(false);
  });
});

describe("openMemoryDatabase", () => {
  it("has the full schema", () => {
    const db = t.track(openMemoryDatabase());
    expect(tables(db)).toEqual(expect.arrayContaining(["items", "leads"]));
  });
});

describe("schema v2", () => {
  it("upgrades stored lead items from the v1 shape", () => {
    const dir = t.dir();
    const v1 = new Database(path.join(dir, DB_FILE));
    v1.exec(SCHEMA_SQL);
    v1.pragma("user_version = 1");
    const old = { id: "l1", items: [{ treeSlug: "oak", treeName: "אלון", qtyRange: "4" }] };
    v1.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)").run(
      "l1", "2026-09-01T00:00:00Z", "new", JSON.stringify(old),
    );
    v1.close();
    const db = t.track(openDatabase(dir));
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    const row = db.prepare("SELECT json FROM leads WHERE id = 'l1'").get() as { json: string };
    expect(JSON.parse(row.json).items).toEqual([
      { itemSlug: "oak", itemName: "אלון", legacyQty: "4", legacy: true },
    ]);
  });
});

describe("schema v2 robustness", () => {
  it("an unreadable lead row is left as is and never blocks startup", () => {
    const dir = t.dir();
    const v1 = new Database(path.join(dir, DB_FILE));
    v1.exec(SCHEMA_SQL);
    v1.pragma("user_version = 1");
    const insert = v1.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)");
    insert.run("bad", "2026-09-01T00:00:00Z", "new", "{not json");
    insert.run("ok", "2026-09-02T00:00:00Z", "new", JSON.stringify({ id: "ok", items: [{ treeSlug: "a", treeName: "א", qtyRange: "" }] }));
    v1.close();
    const db = t.track(openDatabase(dir));
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    const rows = db.prepare("SELECT id, json FROM leads ORDER BY id").all() as { id: string; json: string }[];
    expect(rows[0]).toEqual({ id: "bad", json: "{not json" });
    expect(JSON.parse(rows[1].json).items).toEqual([{ itemSlug: "a", itemName: "א", legacy: true }]);
  });
});

describe("schema v3", () => {
  it("drops the retired built-in category", () => {
    const dir = t.dir();
    const v2 = new Database(path.join(dir, DB_FILE));
    v2.exec(SCHEMA_SQL);
    v2.pragma("user_version = 2");
    const insert = v2.prepare("INSERT INTO categories (slug, name_he, kind, intro_he, sort, system) VALUES (?, ?, 'tree', '', ?, ?)");
    insert.run("דיירים-ותיקים", "דיירים ותיקים", 0, "veterans");
    insert.run("עצי-זית", "עצי זית", 1, null);
    v2.close();
    const db = t.track(openDatabase(dir));
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    expect(db.prepare("SELECT slug FROM categories").all()).toEqual([{ slug: "עצי-זית" }]);
  });
});

describe("schema v4", () => {
  it("files each existing lead under its tab", () => {
    const dir = t.dir();
    const v3 = new Database(path.join(dir, DB_FILE));
    v3.exec(SCHEMA_SQL);
    v3.pragma("user_version = 3");
    const insert = v3.prepare("INSERT INTO leads (id, created_at, status, json) VALUES (?, ?, ?, ?)");
    insert.run("r", "2026-01-01T00:00:00Z", "new", JSON.stringify({ id: "r", channel: "rfq", interest: "", isPro: false, items: [] }));
    insert.run("v", "2026-01-02T00:00:00Z", "new", JSON.stringify({ id: "v", channel: "form", topic: "visit", interest: "", isPro: false, items: [] }));
    insert.run("bad", "2026-01-03T00:00:00Z", "new", "{not json");
    v3.close();
    const db = t.track(openDatabase(dir));
    expect(db.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    expect(db.prepare("SELECT id, kind FROM leads ORDER BY id").all()).toEqual([
      { id: "bad", kind: "other" },
      { id: "r", kind: "quote" },
      { id: "v", kind: "visit" },
    ]);
  });
});

describe("openForBuild", () => {
  it("reads an older-schema file through an upgraded in-memory copy, never touching the file", () => {
    const dir = t.dir();
    const v3 = new Database(path.join(dir, DB_FILE));
    v3.pragma("journal_mode = WAL"); // like the real file
    v3.exec(SCHEMA_SQL);
    v3.pragma("user_version = 3");
    v3.prepare("INSERT INTO leads (id, created_at, status, json) VALUES ('a', '2026-01-01', 'new', '{\"id\":\"a\",\"channel\":\"rfq\",\"interest\":\"\",\"isPro\":false,\"items\":[]}')").run();
    v3.close();
    const db = t.track(openForBuild(dir));
    expect(db.prepare("SELECT kind FROM leads WHERE id = 'a'").get()).toEqual({ kind: "quote" });
    const onDisk = t.track(new Database(path.join(dir, DB_FILE), { readonly: true }));
    expect(onDisk.pragma("user_version", { simple: true })).toBe(3);
  });
  it("reads a current file read-only as before", () => {
    const dir = t.dir();
    t.track(openDatabase(dir)).close();
    const db = t.track(openForBuild(dir));
    expect(db.readonly).toBe(true);
  });
});

describe("openForBuild: read-only copy", () => {
  it("refuses writes to the upgraded in-memory copy", () => {
    const dir = t.dir();
    const v3 = new Database(path.join(dir, DB_FILE));
    v3.pragma("journal_mode = WAL");
    v3.exec(SCHEMA_SQL);
    v3.pragma("user_version = 3");
    v3.close();
    const db = t.track(openForBuild(dir));
    expect(() => db.prepare("INSERT INTO docs (key, json) VALUES ('x', '1')").run()).toThrow();
  });
});
