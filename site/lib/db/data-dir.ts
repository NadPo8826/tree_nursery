import path from "node:path";

/**
 * Where the DB, uploads and backups live: DATA_DIR (resolved absolute) or
 * ./.data. Production sets an absolute DATA_DIR outside the app checkout
 * (PLAN track D). No native imports here — safe for any server module.
 */
export function dataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), ".data");
}
