import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { auditLogs } from "@/server/db/schema";

export interface TenantScope {
  restaurantId: string;
  isSuperAdmin?: boolean;
  actorUserId?: string | null;
  actorRole?: string | null;
}

const tenantStorage = new AsyncLocalStorage<TenantScope>();

export function getTenantScope(): TenantScope | undefined {
  return tenantStorage.getStore();
}

export function requireTenantScope(): TenantScope {
  const scope = tenantStorage.getStore();
  if (!scope || (!scope.restaurantId && !scope.isSuperAdmin)) {
    throw new Error("TENANT_SCOPE_REQUIRED");
  }
  return scope;
}

/**
 * Sets PostgreSQL session GUCs (`app.restaurant_id` and `app.is_super_admin`)
 * for the duration of the callback so Row-Level Security policies enforce
 * strict tenant isolation at the database level.
 */
export async function runWithTenantScope<T>(
  scope: TenantScope,
  fn: () => Promise<T> | T,
): Promise<T> {
  return tenantStorage.run(scope, async () => {
    const rid = scope.restaurantId ?? "";
    const superAdminFlag = scope.isSuperAdmin ? "true" : "false";
    await db.execute(
      sql`SELECT set_config('app.restaurant_id', ${rid}, true), set_config('app.is_super_admin', ${superAdminFlag}, true)`,
    );
    return await fn();
  });
}

export function assertSameTenant(
  recordRestaurantId: string | null | undefined,
  expectedRestaurantId: string | null | undefined,
): void {
  if (!recordRestaurantId || !expectedRestaurantId || recordRestaurantId !== expectedRestaurantId) {
    throw new TenantAccessDeniedError("CROSS_TENANT_ACCESS_DENIED");
  }
}

export class TenantAccessDeniedError extends Error {
  public readonly status = 403;
  public readonly code = "CROSS_TENANT_ACCESS_DENIED";

  constructor(message = "Cross-tenant access denied") {
    super(message);
    this.name = "TenantAccessDeniedError";
  }
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(prefix = "tbl_tok"): string {
  return `${prefix}_${randomBytes(24).toString("hex")}`;
}

export function generateRestaurantJoinCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(5);
  let out = "";
  for (let i = 0; i < 5; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `TBL-${out}`;
}

export function generatePairingCode(): string {
  const num = Math.floor(100000 + (randomBytes(4).readUInt32BE(0) % 900000));
  return `PAIR-${num}`;
}

export async function recordAuditLog(entry: {
  restaurantId?: string | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  outcome?: "allow" | "deny";
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const store = getTenantScope();
    await db.insert(auditLogs).values({
      id: `aud_${randomUUID()}`,
      restaurantId: entry.restaurantId ?? store?.restaurantId ?? null,
      actorUserId: entry.actorUserId ?? store?.actorUserId ?? null,
      actorRole: entry.actorRole ?? store?.actorRole ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      outcome: entry.outcome ?? "allow",
      // The audit_logs.metadata column is NOT NULL in the database, so never send null.
      metadata: JSON.stringify(entry.metadata ?? {}),
    });
  } catch (err) {
    console.error("[audit] failed to record audit log", entry.action, err);
  }
}