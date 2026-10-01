import { upgradeLegacyLeadItem } from "@/lib/lead-items";
import type { LeadItem } from "@/lib/types";
import type { Db } from "./sqlite";

/** Data steps run by applySchema; key = the version the step upgrades TO. */
export const MIGRATIONS: Record<number, (db: Db) => void> = {
  // v2: lead items {treeSlug, treeName, qtyRange} → {itemSlug, itemName, legacyQty, legacy}
  2: (db) => {
    const rows = db.prepare("SELECT id, json FROM leads").all() as { id: string; json: string }[];
    const save = db.prepare("UPDATE leads SET json = ? WHERE id = ?");
    for (const row of rows) {
      let lead: { items?: unknown[] };
      try {
        lead = JSON.parse(row.json);
      } catch {
        // never let one damaged row keep the site from starting; it stays as it was
        console.error(`schema v2: lead ${row.id} is not valid JSON — left unchanged`);
        continue;
      }
      const items = (Array.isArray(lead.items) ? lead.items : [])
        .map(upgradeLegacyLeadItem)
        .filter((i): i is LeadItem => i !== null);
      save.run(JSON.stringify({ ...lead, items }), row.id);
    }
  },
  // v3: the built-in "דיירים ותיקים" category is retired (owner decision 2026-10-01);
  // it never held items, so deleting it can't hit the items foreign key
  3: (db) => {
    db.prepare("DELETE FROM categories WHERE system IS NOT NULL").run();
  },
};
