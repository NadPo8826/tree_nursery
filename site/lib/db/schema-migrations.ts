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
      const lead = JSON.parse(row.json) as { items?: unknown[] };
      const items = (Array.isArray(lead.items) ? lead.items : [])
        .map(upgradeLegacyLeadItem)
        .filter((i): i is LeadItem => i !== null);
      save.run(JSON.stringify({ ...lead, items }), row.id);
    }
  },
};
