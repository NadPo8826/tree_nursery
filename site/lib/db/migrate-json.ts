import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { israelToday } from "@/lib/catalog";
import { normalizeDbShape } from "./defaults";
import { importDbShape, type ImportCounts } from "./import";
import { applySchema, DB_FILE } from "./sqlite";

export interface MigrationResult {
  status: "migrated" | "already-migrated" | "nothing-to-migrate";
  counts?: ImportCounts;
  report: string[];
}

const TABLE_FOR: Record<keyof ImportCounts, string> = {
  categories: "categories",
  items: "items",
  leads: "leads",
  reminders: "reminders",
  guides: "guides",
  projects: "projects",
  testimonials: "testimonials",
  clients: "clients",
};

/**
 * One-shot db.json → nursery.db (spec §3). Never runs from a request or
 * the build. Builds a temp DB in one transaction, verifies row counts, then
 * renames it into place; on any failure db.json is untouched and no
 * nursery.db exists. db.json is then moved to backups/ (rotated with the
 * nightly backups — it holds customer PII) and the repair report is saved
 * next to it as migration-report-<date>.txt (kept).
 */
export function migrateJsonFile(dir: string): MigrationResult {
  try {
    process.umask(0o077); // the DB, its -wal/-shm and backups: owner-only
  } catch {
    /* not supported in this runtime */
  }
  const dbFile = path.join(dir, DB_FILE);
  const jsonFile = path.join(dir, "db.json");
  if (fs.existsSync(dbFile)) return { status: "already-migrated", report: [] };
  if (!fs.existsSync(jsonFile)) return { status: "nothing-to-migrate", report: [] };

  const lockFile = path.join(dir, "migrate.lock");
  let lock: number;
  try {
    lock = fs.openSync(lockFile, "wx");
  } catch {
    throw new Error("migration already running (migrate.lock exists) — if it crashed, delete the lock file and retry");
  }
  const tmp = path.join(dir, `${DB_FILE}.tmp`);
  const removeTmp = () => {
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) fs.rmSync(f, { force: true });
  };
  try {
    const shape = normalizeDbShape(JSON.parse(fs.readFileSync(jsonFile, "utf8")));
    removeTmp();
    const report: string[] = [];
    const db = new Database(tmp);
    let counts: ImportCounts;
    try {
      db.pragma("foreign_keys = ON");
      applySchema(db);
      counts = db.transaction(() => importDbShape(db, shape, report))();
      for (const [key, table] of Object.entries(TABLE_FOR) as [keyof ImportCounts, string][]) {
        const { n } = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
        if (n !== counts[key]) throw new Error(`count mismatch in ${table}: imported ${counts[key]}, found ${n}`);
      }
      if (counts.leads !== shape.leads.length) throw new Error("leads were dropped — aborting");
      if (counts.items !== shape.trees.length) throw new Error("trees were dropped — aborting");
    } finally {
      db.close();
    }
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, dbFile);
    const backups = path.join(dir, "backups");
    fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
    fs.chmodSync(backups, 0o700);
    const day = israelToday();
    const moved = path.join(backups, `db.json.migrated-${day}`);
    fs.renameSync(jsonFile, moved);
    fs.chmodSync(moved, 0o600);
    const lines = [`Migration ${new Date().toISOString()}`, JSON.stringify(counts), ...(report.length ? report : ["(no repairs needed)"])];
    fs.writeFileSync(path.join(backups, `migration-report-${day}.txt`), lines.join("\n") + "\n", {
      mode: 0o600,
    });
    return { status: "migrated", counts, report };
  } catch (e) {
    removeTmp();
    throw e;
  } finally {
    fs.closeSync(lock);
    fs.rmSync(lockFile, { force: true });
  }
}
