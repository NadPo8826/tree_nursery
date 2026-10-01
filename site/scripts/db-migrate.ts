import { runMigration } from "@/lib/db/migrate-cli";

try {
  const { dir, result } = runMigration(process.cwd());
  console.log(`Data directory: ${dir}`);
  if (result.status === "already-migrated") {
    console.log("nursery.db already exists — nothing to do.");
  } else if (result.status === "nothing-to-migrate") {
    console.log("No db.json — nothing to migrate (development seeds a fresh DB on first start).");
  } else {
    console.log("Migrated db.json → nursery.db");
    console.table(result.counts);
    for (const line of result.report) console.log(`• ${line}`);
    console.log("The report is saved in backups/migration-report-<date>.txt");
  }
} catch (e) {
  console.error("Migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
}
