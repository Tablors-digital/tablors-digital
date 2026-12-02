import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { withAuthDb } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { recordAuditLog } from "@/server/modules/tenant/context";
import { checkPasswordPolicy } from "@/server/modules/auth/credentials";
import { hashPassword } from "@/server/modules/auth/password";

export type KitchenAccount = { id: string; username: string | null; active: boolean };

/** The tenant's kitchen login, strictly scoped to one restaurant. */
export async function getKitchenAccount(restaurantId: string): Promise<KitchenAccount | null> {
  const [k] = await withAuthDb((tx) => tx
    .select({ id: users.id, username: users.username, active: users.active })
    .from(users)
    .where(and(eq(users.restaurantId, restaurantId), eq(users.role, "kitchen")))
    .limit(1));
  return k ?? null;
}

export async function resetKitchenPassword(input: {
  restaurantId: string;
  actorUserId: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  if (input.newPassword !== input.confirmPassword) {
    return { ok: false, message: "Passwords do not match." };
  }
  // Same rule set as onboarding / reset (min 8 chars, at least one letter and one number).
  const policy = checkPasswordPolicy(input.newPassword);
  if (!policy.ok) return { ok: false, message: policy.message };

  const kitchen = await getKitchenAccount(input.restaurantId);
  if (!kitchen) return { ok: false, message: "No kitchen account found for this restaurant." };

  const passwordHash = await hashPassword(input.newPassword);

  const updated = await withAuthDb(async (tx) => {
    const [row] = await tx
      .update(users)
      .set({ passwordHash, failedAttempts: 0, lockedUntil: null, updatedAt: sql`now()` })
      .where(
        and(
          eq(users.id, kitchen.id),
          eq(users.restaurantId, input.restaurantId), // tenant guard
          eq(users.role, "kitchen"),
        ),
      )
      .returning({ id: users.id });
    if (!row) return false;
    // Sign the old password out of any kitchen display still logged in.
    await tx.delete(sessions).where(eq(sessions.userId, row.id));
    return true;
  });
  if (!updated) return { ok: false, message: "Could not update the kitchen password." };

  await recordAuditLog({
    restaurantId: input.restaurantId,
    actorUserId: input.actorUserId,
    actorRole: "owner",
    action: "owner.kitchen_password_reset",
    targetType: "user",
    targetId: kitchen.id,
  });
  return { ok: true, message: "Kitchen password updated. Sign in at /kitchen with the new password." };
}