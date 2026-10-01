import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runMigration } from "@/lib/db/migrate-cli";
import { tempDataDirs } from "@/lib/testing/temp-db";

const t = tempDataDirs();
const env = process.env as Record<string, string | undefined>;
const nodeEnv = env.NODE_ENV;
afterEach(() => {
  delete env.DATA_DIR;
  env.NODE_ENV = nodeEnv;
});

describe("runMigration", () => {
  it("reads DATA_DIR from the app's .env.local, like Next does", () => {
    const cwd = t.dir();
    const data = t.dir();
    fs.writeFileSync(path.join(cwd, ".env.local"), `DATA_DIR=${data.replaceAll("\\", "/")}\n`);
    fs.writeFileSync(path.join(data, "db.json"), JSON.stringify({ trees: [], leads: [] }));
    // Next never loads .env.local under NODE_ENV=test; the real CLI runs as development/production
    env.NODE_ENV = "development";
    const { dir, result } = runMigration(cwd, true);
    expect(path.resolve(dir)).toBe(path.resolve(data));
    expect(result.status).toBe("migrated");
    expect(fs.existsSync(path.join(data, "nursery.db"))).toBe(true);
  });
});
