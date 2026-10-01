import { loadEnvConfig } from "@next/env";
import { dataDir } from "./data-dir";
import { migrateJsonFile, type MigrationResult } from "./migrate-json";

/**
 * The migration as the CLI runs it. Loads .env files exactly like Next does
 * (.env.local etc.), so DATA_DIR here is the same directory the app reads.
 */
export function runMigration(
  cwd: string,
  dev = process.env.NODE_ENV !== "production",
): { dir: string; result: MigrationResult } {
  loadEnvConfig(cwd, dev, { info: () => {}, error: console.error }, true);
  const dir = dataDir();
  return { dir, result: migrateJsonFile(dir) };
}
