import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./data-dir";
import { seedDbShape } from "./defaults";
import { importDbShape } from "./import";
import { DB_FILE, openDatabase, openForBuild, openMemoryDatabase, type Db } from "./sqlite";

const g = globalThis as typeof globalThis & { __nurseryDb?: Db };

/**
 * The process-wide connection (survives dev hot reloads). Rules (spec §3):
 * - `next build` never writes: the file read-only (an upgraded in-memory copy
 *   when its schema is older), or an empty in-memory DB;
 * - db.json without nursery.db → refuse until `npm run db:migrate`;
 * - production never creates or seeds a DB;
 * - development seeds data/* only when there is no data at all.
 */
export function getDb(): Db {
  if (g.__nurseryDb) return g.__nurseryDb;
  const dir = dataDir();
  const file = path.join(dir, DB_FILE);
  const building = process.env.NEXT_PHASE === "phase-production-build";
  let db: Db;
  if (building) {
    db = fs.existsSync(file) ? openForBuild(dir) : openMemoryDatabase();
  } else if (fs.existsSync(file)) {
    db = openDatabase(dir, { mustExist: true });
  } else if (fs.existsSync(path.join(dir, "db.json"))) {
    throw new Error(`Found ${dir}/db.json but no ${DB_FILE} — run \`npm run db:migrate\` first.`);
  } else if (process.env.NODE_ENV === "production") {
    throw new Error(`No database at ${file}. Production never creates an empty one — restore a backup or run the migration.`);
  } else {
    const fresh = openDatabase(dir);
    fresh.transaction(() => importDbShape(fresh, seedDbShape(), []))();
    db = fresh;
  }
  if (process.env.NODE_ENV === "production" && !building && !process.env.DATA_DIR) {
    console.warn(
      "DATA_DIR is not set — data lives in ./.data inside the app folder. Set an absolute DATA_DIR outside the app for production (PLAN track D).",
    );
  }
  g.__nurseryDb = db;
  return db;
}
