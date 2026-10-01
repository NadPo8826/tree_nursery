import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { MIGRATIONS } from "./schema-migrations";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";

export type Db = Database.Database;
export const DB_FILE = "nursery.db";

export interface OpenOptions {
  /** Throw instead of creating a new file (production). */
  mustExist?: boolean;
  /** Read-only, never creates or migrates (next build). */
  readonly?: boolean;
}

export function applySchema(db: Db): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version >= SCHEMA_VERSION) return;
  // one IMMEDIATE transaction (write lock up front): a failed data step leaves
  // the file at its old version, and a second process opening at the same
  // moment re-reads the version inside the lock instead of migrating twice
  db.transaction(() => {
    const current = db.pragma("user_version", { simple: true }) as number;
    if (current >= SCHEMA_VERSION) return;
    db.exec(SCHEMA_SQL);
    for (let v = current + 1; v <= SCHEMA_VERSION; v++) MIGRATIONS[v]?.(db);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  }).immediate();
}

/**
 * Opens <dir>/nursery.db. Writable connections get WAL (readers never block
 * the writer), secure_delete (deleted PII is overwritten), and the schema.
 * Every open runs quick_check: a damaged file fails loudly at startup
 * instead of corrupting further.
 */
export function openDatabase(dir: string, opts: OpenOptions = {}): Db {
  const readonly = Boolean(opts.readonly);
  if (!readonly) {
    try {
      process.umask(0o077); // DB, -wal/-shm and backups readable by the app user only
    } catch {
      /* not supported in this runtime (e.g. worker threads) */
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const db = new Database(path.join(dir, DB_FILE), {
    readonly,
    fileMustExist: readonly || Boolean(opts.mustExist),
  });
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  if (!readonly) {
    try {
      fs.chmodSync(path.join(dir, DB_FILE), 0o600); // also files created before the umask existed
    } catch {
      /* best effort (Windows ignores POSIX modes) */
    }
    db.pragma("journal_mode = WAL");
    db.pragma("secure_delete = ON");
    applySchema(db);
  }
  const check = db.pragma("quick_check", { simple: true });
  if (check !== "ok") {
    db.close();
    throw new Error(`nursery.db failed its integrity check (${String(check)}) — restore a backup`);
  }
  return db;
}

/** Empty DB with the schema — `next build` without a data file. */
export function openMemoryDatabase(): Db {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  applySchema(db);
  return db;
}
