import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { backupDatabase } from "@/lib/db/backup";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();

describe("backupDatabase", () => {
  it("writes a checked copy and keeps the newest 14 backups of any kind", () => {
    const dir = t.dir();
    const db = t.db(dir);
    db.prepare("INSERT INTO docs (key, json) VALUES ('settings', '{}')").run();
    const backups = path.join(dir, "backups");
    fs.mkdirSync(backups, { recursive: true });
    for (let i = 1; i <= 15; i++) {
      const f = path.join(backups, `db-2026-08-${String(i).padStart(2, "0")}.json`);
      fs.writeFileSync(f, "{}");
      fs.utimesSync(f, new Date(2026, 7, i), new Date(2026, 7, i));
    }
    const file = backupDatabase(db, dir, "2026-10-01");
    expect(path.basename(file)).toBe("nursery-2026-10-01.db");
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare("SELECT key FROM docs").get()).toEqual({ key: "settings" });
    copy.close();
    const left = fs.readdirSync(backups);
    expect(left).toHaveLength(14);
    expect(left).toContain("nursery-2026-10-01.db");
    expect(left).not.toContain("db-2026-08-01.json");
  });
});
