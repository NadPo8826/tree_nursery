import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { openDatabase, type Db } from "@/lib/db/sqlite";

/** Per-test temp data dirs and DBs, closed and deleted after each test. */
export function tempDataDirs() {
  const dirs: string[] = [];
  const dbs: Db[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) if (db.open) db.close();
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
  const dir = (): string => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "nursery-test-"));
    dirs.push(d);
    return d;
  };
  const track = (db: Db): Db => {
    dbs.push(db);
    return db;
  };
  return { dir, track, db: (d?: string): Db => track(openDatabase(d ?? dir())) };
}
