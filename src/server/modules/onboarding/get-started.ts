import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import argon2 from "argon2";
import { db } from "@/server/db/client";
import {
  areas,
  categories,
  restaurants,
  restaurantTables,
  staffInvites,
  users,
} from "@/server/db/schema";
import {
  generateRestaurantJoinCode,
  hashOpaqueToken,
  recordAuditLog,
} from "@/server/modules/tenant/context";

export async function registerNewRestaurant(input: {
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<
  | { ok: true; restaurantId: string; joinCode: string; userId: string }
  | { ok: false; error: string }
> {
  const name = input.restaurantName.trim();
  const ownerName = input.ownerName.trim();
  const email = input.email.trim().toLowerCase();
  const phone = input.phone.trim();

  if (!name || !ownerName || !email || input.password.length < 8) {
    return {
      ok: false,
      error: "Provide restaurant name, owner name, email, and an 8+ char password.",
    };
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    return { ok: false, error: "Unable to complete registration with that email." };
  }

  const restaurantId = `rest_${randomUUID()}`;
  const userId = `usr_${randomUUID()}`;
  const joinCode = generateRestaurantJoinCode();
  const passwordHash = await argon2.hash(input.password);

  await db.insert(restaurants).values({
    id: restaurantId,
    code: joinCode,
    name,
    ownerName,
    email,
    phone,
    timezone: "Asia/Kolkata",
  });

  // Owner role is assigned server-side; super_admin can never be self-registered.
  await db.insert(users).values({
    id: userId,
    restaurantId,
    role: "owner",
    name: ownerName,
    email,
    passwordHash,
    active: true,
  });

  // Provision initial empty operational structure for Owner & Kitchen dashboards.
  await db.insert(areas).values({
    id: `area_${randomUUID()}`,
    restaurantId,
    name: "Main Hall",
    sortOrder: 0,
  });

  await db.insert(categories).values({
    id: `cat_${randomUUID()}`,
    restaurantId,
    name: "Mains",
    sortOrder: 0,
  });

  await recordAuditLog({
    restaurantId,
    actorUserId: userId,
    actorRole: "owner",
    action: "restaurant.registered",
    targetType: "restaurant",
    targetId: restaurantId,
    metadata: { joinCode },
  });

  return { ok: true, restaurantId, joinCode, userId };
}

export async function createStaffInvite(params: {
  restaurantId: string;
  actorUserId: string;
  role: "manager" | "cashier" | "kitchen";
}): Promise<{ ok: true; inviteCode: string; expiresAt: string }> {
  const rawCode = `INV-${randomBytes(4).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);

  await db.insert(staffInvites).values({
    id: `inv_${randomUUID()}`,
    restaurantId: params.restaurantId,
    codeHash: hashOpaqueToken(rawCode),
    role: params.role,
    createdByUserId: params.actorUserId,
    expiresAt,
  });

  await recordAuditLog({
    restaurantId: params.restaurantId,
    actorUserId: params.actorUserId,
    actorRole: "owner",
    action: "staff.invite_created",
    targetType: "staff_invite",
    metadata: { assignedRole: params.role },
  });

  return { ok: true, inviteCode: rawCode, expiresAt: expiresAt.toISOString() };
}

/**
 * Joins an existing restaurant via Restaurant ID/Code + valid owner invite.
 * Uses generic error messages so invalid IDs or codes never enumerate tenants.
 */
export async function joinRestaurantWithInvite(input: {
  restaurantCodeOrId: string;
  inviteCode: string;
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true; restaurantId: string; userId: string } | { ok: false; error: string }> {
  const codeInput = input.restaurantCodeOrId.trim();
  const inviteHash = hashOpaqueToken(input.inviteCode.trim().toUpperCase());
  const email = input.email.trim().toLowerCase();
  const now = new Date();

  const [restaurant] = await db
    .select({ id: restaurants.id })
    .from(restaurants)
    .where(or(eq(restaurants.id, codeInput), eq(restaurants.code, codeInput.toUpperCase())))
    .limit(1);

  const targetRestaurantId = restaurant?.id;
  if (!targetRestaurantId) {
    return { ok: false, error: "Could not verify restaurant code or invitation." };
  }

  const [invite] = await db
    .select()
    .from(staffInvites)
    .where(
      and(
        eq(staffInvites.restaurantId, targetRestaurantId),
        eq(staffInvites.codeHash, inviteHash),
        isNull(staffInvites.usedAt),
        gt(staffInvites.expiresAt, now),
      ),
    )
    .limit(1);

  if (!invite) {
    return { ok: false, error: "Could not verify restaurant code or invitation." };
  }

  const userId = `usr_${randomUUID()}`;
  const passwordHash = await argon2.hash(input.password);

  await db.insert(users).values({
    id: userId,
    restaurantId: targetRestaurantId,
    role: invite.role,
    name: input.name.trim(),
    email,
    passwordHash,
    active: true,
  });

  await db
    .update(staffInvites)
    .set({ usedAt: now, usedByUserId: userId })
    .where(eq(staffInvites.id, invite.id));

  await recordAuditLog({
    restaurantId: targetRestaurantId,
    actorUserId: userId,
    actorRole: invite.role,
    action: "staff.joined_via_invite",
    targetType: "user",
    targetId: userId,
    metadata: { assignedRole: invite.role },
  });

  return { ok: true, restaurantId: targetRestaurantId, userId };
}

/** Non-enumerating customer lookup: returns only public table/restaurant routing info when valid. */
export async function resolveCustomerJoinTarget(params: {
  restaurantCode: string;
  tableId: string;
}): Promise<{ ok: true; restaurantId: string; tableId: string } | { ok: false; error: string }> {
  const codeTrimmed = params.restaurantCode.trim();
  const [rest] = await db
    .select({ id: restaurants.id })
    .from(restaurants)
    .where(or(eq(restaurants.id, codeTrimmed), eq(restaurants.code, codeTrimmed.toUpperCase())))
    .limit(1);

  if (!rest) {
    return { ok: false, error: "Invalid restaurant or table reference." };
  }

  const [tbl] = await db
    .select({ id: restaurantTables.id })
    .from(restaurantTables)
    .where(
      and(
        eq(restaurantTables.id, params.tableId.trim()),
        eq(restaurantTables.restaurantId, rest.id),
        isNull(restaurantTables.archivedAt),
      ),
    )
    .limit(1);

  if (!tbl) {
    return { ok: false, error: "Invalid restaurant or table reference." };
  }

  return { ok: true, restaurantId: rest.id, tableId: tbl.id };
}