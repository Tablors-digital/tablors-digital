import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/server/db/client";
import { devicePairingCodes, deviceTokens, devices, restaurantTables } from "@/server/db/schema";
import {
  assertSameTenant,
  generateOpaqueToken,
  generatePairingCode,
  hashOpaqueToken,
  recordAuditLog,
  runWithTenantScope,
  TenantAccessDeniedError,
} from "@/server/modules/tenant/context";

export const DEVICE_TOKEN_HEADER = "x-tablors-device-token";

export async function issueDevicePairingCode(params: {
  restaurantId: string;
  tableId: string;
  actorUserId?: string | null;
}): Promise<{ ok: true; code: string; expiresAt: string } | { ok: false; error: string }> {
  return runWithTenantScope({ restaurantId: params.restaurantId }, async () => {
    const [table] = await db
      .select()
      .from(restaurantTables)
      .where(
        and(
          eq(restaurantTables.id, params.tableId),
          eq(restaurantTables.restaurantId, params.restaurantId),
          isNull(restaurantTables.archivedAt),
        ),
      )
      .limit(1);

    if (!table) {
      return { ok: false, error: "Table not found in restaurant." };
    }

    const rawCode = generatePairingCode();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 15);

    await db.insert(devicePairingCodes).values({
      id: `pair_${randomUUID()}`,
      restaurantId: params.restaurantId,
      tableId: params.tableId,
      code: rawCode,
      expiresAt,
    });

    await recordAuditLog({
      restaurantId: params.restaurantId,
      actorUserId: params.actorUserId ?? null,
      action: "device.pairing_code_issued",
      targetType: "table",
      targetId: params.tableId,
      metadata: { expiresAt: expiresAt.toISOString() },
    });

    return { ok: true, code: rawCode, expiresAt: expiresAt.toISOString() };
  });
}

export async function claimDevicePairingCode(params: {
  code: string;
  deviceUid?: string;
}): Promise<
  | { ok: true; deviceToken: string; restaurantId: string; tableId: string }
  | { ok: false; error: string }
> {
  const normalized = params.code.trim().toUpperCase();
  const now = new Date();

  const [pairing] = await db
    .select()
    .from(devicePairingCodes)
    .where(
      and(
        eq(devicePairingCodes.code, normalized),
        isNull(devicePairingCodes.usedAt),
        gt(devicePairingCodes.expiresAt, now),
      ),
    )
    .limit(1);

  if (!pairing) {
    return { ok: false, error: "Invalid or expired pairing code." };
  }

  const rawToken = generateOpaqueToken("tdv");
  const tokenHash = hashOpaqueToken(rawToken);
  const tokenId = `dtok_${randomUUID()}`;
  const deviceRecordId = params.deviceUid ? `dev_${params.deviceUid.trim()}` : `dev_${randomUUID()}`;

  await runWithTenantScope({ restaurantId: pairing.restaurantId }, async () => {
    await db
      .update(devicePairingCodes)
      .set({ usedAt: now })
      .where(eq(devicePairingCodes.id, pairing.id));

    await db.insert(deviceTokens).values({
      id: tokenId,
      restaurantId: pairing.restaurantId,
      tableId: pairing.tableId,
      deviceId: deviceRecordId,
      tokenHash,
      lastSeenAt: now,
    });

    if (params.deviceUid) {
      await db
        .insert(devices)
        .values({
          id: deviceRecordId,
          restaurantId: pairing.restaurantId,
          deviceUid: params.deviceUid.trim(),
          tableId: pairing.tableId,
          status: "online",
          lastSeenAt: now,
        })
        .onConflictDoUpdate({
          target: devices.deviceUid,
          set: {
            restaurantId: pairing.restaurantId,
            tableId: pairing.tableId,
            status: "online",
            lastSeenAt: now,
          },
        });
    }

    await recordAuditLog({
      restaurantId: pairing.restaurantId,
      action: "device.paired",
      targetType: "table",
      targetId: pairing.tableId,
      metadata: { tokenId, deviceUid: params.deviceUid ?? null },
    });
  });

  return {
    ok: true,
    deviceToken: rawToken,
    restaurantId: pairing.restaurantId,
    tableId: pairing.tableId,
  };
}

export async function verifyBoundDeviceToken(
  rawToken: string | null | undefined,
  expectedTableId?: string,
  expectedRestaurantId?: string,
): Promise<
  | { ok: true; restaurantId: string; tableId: string; tokenId: string }
  | { ok: false; status: number; error: string }
> {
  if (!rawToken || rawToken.trim().length === 0) {
    return { ok: false, status: 401, error: "DEVICE_TOKEN_REQUIRED" };
  }

  const tokenHash = hashOpaqueToken(rawToken.trim());
  const now = new Date();

  const [row] = await db
    .select()
    .from(deviceTokens)
    .where(and(eq(deviceTokens.tokenHash, tokenHash), isNull(deviceTokens.revokedAt)))
    .limit(1);

  if (!row) {
    return { ok: false, status: 401, error: "DEVICE_TOKEN_INVALID_OR_REVOKED" };
  }

  if (expectedRestaurantId) {
    try {
      assertSameTenant(row.restaurantId, expectedRestaurantId);
    } catch (err) {
      if (err instanceof TenantAccessDeniedError) {
        await recordAuditLog({
          restaurantId: row.restaurantId,
          action: "device.cross_tenant_blocked",
          targetType: "table",
          targetId: expectedTableId ?? row.tableId,
          outcome: "deny",
          metadata: { boundRestaurantId: row.restaurantId, requestedRestaurantId: expectedRestaurantId },
        });
        return { ok: false, status: 403, error: "DEVICE_NOT_BOUND_TO_RESTAURANT" };
      }
      throw err;
    }
  }

  if (expectedTableId && row.tableId !== expectedTableId) {
    await recordAuditLog({
      restaurantId: row.restaurantId,
      action: "device.table_mismatch_blocked",
      targetType: "table",
      targetId: expectedTableId,
      outcome: "deny",
      metadata: { boundTableId: row.tableId, requestedTableId: expectedTableId },
    });
    return { ok: false, status: 403, error: "DEVICE_NOT_BOUND_TO_TABLE" };
  }

  await runWithTenantScope({ restaurantId: row.restaurantId }, async () => {
    await db
      .update(deviceTokens)
      .set({ lastSeenAt: now })
      .where(eq(deviceTokens.id, row.id));
  });

  return {
    ok: true,
    restaurantId: row.restaurantId,
    tableId: row.tableId,
    tokenId: row.id,
  };
}

export async function revokeDeviceToken(params: {
  restaurantId: string;
  tokenId: string;
  actorUserId?: string | null;
}): Promise<boolean> {
  return runWithTenantScope({ restaurantId: params.restaurantId }, async () => {
    const [existing] = await db
      .select()
      .from(deviceTokens)
      .where(and(eq(deviceTokens.id, params.tokenId), eq(deviceTokens.restaurantId, params.restaurantId)))
      .limit(1);

    if (!existing) return false;

    await db
      .update(deviceTokens)
      .set({ revokedAt: new Date() })
      .where(eq(deviceTokens.id, params.tokenId));

    await recordAuditLog({
      restaurantId: params.restaurantId,
      actorUserId: params.actorUserId ?? null,
      action: "device.token_revoked",
      targetType: "device_token",
      targetId: params.tokenId,
    });

    return true;
  });
}