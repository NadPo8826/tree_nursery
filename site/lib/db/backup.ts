import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Db } from "./sqlite";

const BACKUP_FILE = /^(nursery-\d{4}-\d{2}-\d{2}\.db|db-\d{4}-\d{2}-\d{2}\.json|db\.json\.migrated-\d{4}-\d{2}-\d{2})$/;

/**
 * Nightly snapshot via VACUUM INTO (consistent while the app runs), then a
 * quick_check of the copy. Keeps the newest `keep` backups of every kind —
 * the old JSON backups and the migrated db.json age out with them.
 * Restore: stop the app, copy a backup over nursery.db, start (README).
 */
export function backupDatabase(db: Db, dir: string, day: string, keep = 14): string {
  const backups = path.join(dir, "backups");
  fs.mkdirSync(backups, { recursive: true, mode: 0o700 });
  const target = path.join(backups, `nursery-${day}.db`);
  fs.rmSync(target, { force: true });
  db.prepare("VACUUM INTO ?").run(target);
  fs.chmodSync(target, 0o600);
  const copy = new Database(target, { readonly: true, fileMustExist: true });
  try {
    const check = copy.pragma("quick_check", { simple: true });
    if (check !== "ok") throw new Error(`backup failed its integrity check: ${String(check)}`);
  } finally {
    copy.close();
  }
  const all = fs
    .readdirSync(backups)
    .filter((f) => BACKUP_FILE.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(backups, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const { f } of all.slice(keep)) fs.rmSync(path.join(backups, f), { force: true });
  return target;
}
