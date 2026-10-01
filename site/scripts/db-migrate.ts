import { dataDir } from "@/lib/db/data-dir";
import { migrateJsonFile } from "@/lib/db/migrate-json";

const dir = dataDir();
try {
  const result = migrateJsonFile(dir);
  if (result.status === "already-migrated") {
    console.log(`nursery.db already exists in ${dir} — nothing to do.`);
  } else if (result.status === "nothing-to-migrate") {
    console.log(`No db.json in ${dir} — nothing to migrate (development seeds a fresh DB on first start).`);
  } else {
    console.log(`Migrated ${dir}/db.json → nursery.db`);
    console.table(result.counts);
    for (const line of result.report) console.log(`• ${line}`);
  }
} catch (e) {
  console.error("Migration failed — db.json was left untouched:", e instanceof Error ? e.message : e);
  process.exit(1);
}
