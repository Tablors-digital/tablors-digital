"use server";

import { revalidatePath } from "next/cache";

import { getDbSession } from "@/server/modules/auth/session";
import {
  createTableDb,
  removeTableDb,
} from "@/server/modules/data/tables-db";
import { recordAuditLog, runWithTenantScope } from "@/server/modules/tenant/context";

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function revalidateTables() {
  revalidatePath("/owner/tables");
  revalidatePath("/owner");
}

export async function createTableAction(formData: FormData): Promise<void> {
  const session = await getDbSession();
  if (!session || session.role !== "owner" || !session.restaurantId) return;

  const label = readString(formData, "label");
  if (!label) return;

  const restaurantId = session.restaurantId;
  const result = await runWithTenantScope(
    { restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => createTableDb(restaurantId, label),
  );
  if (!result.ok) return;

  await recordAuditLog({
    restaurantId,
    actorUserId: session.userId ?? null,
    actorRole: session.role,
    action: "table.created",
    targetType: "table",
    targetId: result.table.id,
    metadata: { label },
  });

  revalidateTables();
}

export async function removeTableAction(formData: FormData): Promise<void> {
  const session = await getDbSession();
  if (!session || session.role !== "owner" || !session.restaurantId) return;

  const tableId = readString(formData, "tableId");
  if (!tableId) return;

  const restaurantId = session.restaurantId;
  const result = await runWithTenantScope(
    { restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => removeTableDb(restaurantId, tableId),
  );
  if (!result.ok) return;

  await recordAuditLog({
    restaurantId,
    actorUserId: session.userId ?? null,
    actorRole: session.role,
    action: "table.removed",
    targetType: "table",
    targetId: tableId,
  });

  revalidateTables();
}