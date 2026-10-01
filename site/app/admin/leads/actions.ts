"use server";

import { revalidatePath } from "next/cache";
import { repo } from "@/lib/db";
import type { LeadStatus } from "@/lib/db";
import { requireAdmin } from "@/lib/admin-guard";

/** Lead status and deletion. Every action checks the session first. */

export async function setLeadStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as LeadStatus;
  if (id && ["new", "contacted", "visited", "planted"].includes(status)) {
    await repo.setLeadStatus(id, status);
    revalidatePath("/admin/leads");
  }
}

export async function deleteLeadAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (id) {
    await repo.deleteLead(id);
    revalidatePath("/admin/leads");
  }
}
