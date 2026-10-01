import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DB_FILE, openDatabase, openMemoryDatabase } from "@/lib/db/sqlite";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

const tables = (db: ReturnType<typeof openMemoryDatabase>) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);

describe("openDatabase", () => {
  it("creates the schema with WAL, foreign keys and the schema version", () => {
    const db = t.db();
    expect(tables(db)).toEqual(expect.arrayContaining(["categories", "items", "item_options", "leads", "docs", "analytics_paths"]));
    expect(db.pragma("user_version", { simple: true })).toBe(1);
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
