"use server";

import { revalidatePath } from "next/cache";
import { requireAdminPage } from "@/server/modules/admin/guard";
import { deleteLeadDb } from "@/server/modules/data/devices-db";

export type DeleteLeadResult = { ok: boolean; error?: string };

export async function deleteLeadAction(id: string): Promise<DeleteLeadResult> {
  const { canMutate } = await requireAdminPage();
  if (!canMutate) {
    return { ok: false, error: "You don't have permission to delete requests." };
  }

  if (typeof id !== "string" || id.length < 1 || id.length > 100) {
    return { ok: false, error: "Invalid request." };
  }

  try {
    const deleted = await deleteLeadDb(id);
    if (!deleted) return { ok: false, error: "That request was already removed." };
  } catch (err) {
    console.error("[admin] Failed to delete lead:", err);
    return { ok: false, error: "Could not delete. Please try again." };
  }

  revalidatePath("/admin");
  return { ok: true };
}