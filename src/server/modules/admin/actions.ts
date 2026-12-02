"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { restaurants } from "@/server/db/schema";
import { recordAuditLog } from "@/server/modules/tenant/context";
import { getAdminActor } from "./guard";
import { onboardRestaurant, type OnboardResult } from "./onboarding";
import { isPlanId } from "./plans";

export type AdminMutationResult = { ok: true } | { ok: false; error: string };

export async function onboardRestaurantAction(formData: FormData): Promise<OnboardResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Sign in with a super-admin account to onboard restaurants." };

  const text = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };

  const result = await onboardRestaurant(
    {
      restaurantName: text("restaurantName"),
      ownerName: text("ownerName"),
      email: text("email"),
      phone: text("phone"),
      city: text("city"),
      address: text("address"),
      tableCount: Number(text("tableCount") || "0"),
      devicesNeeded: Number(text("devicesNeeded") || "0"),
      plan: text("plan"),
      ownerUsername: text("ownerUsername"),
      ownerPassword: text("ownerPassword"),
      kitchenUsername: text("kitchenUsername"),
      kitchenPassword: text("kitchenPassword"),
    },
    actor,
  );

  if (result.ok) {
    revalidatePath("/admin");
  }
  return result;
}

export async function setRestaurantActiveAction(
  restaurantId: string,
  active: boolean,
): Promise<AdminMutationResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Unauthorized." };
  if (!restaurantId) return { ok: false, error: "Missing restaurant ID." };

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);
      await tx
        .update(restaurants)
        .set({ active: Boolean(active), updatedAt: new Date() })
        .where(eq(restaurants.id, restaurantId));
    });

    await recordAuditLog({
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: active ? "restaurant.activated_by_admin" : "restaurant.deactivated_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: { active: Boolean(active) },
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/restaurants/${restaurantId}`);
    return { ok: true };
  } catch (err) {
    console.error("[admin] setRestaurantActiveAction failed", err);
    return { ok: false, error: "Could not update restaurant status." };
  }
}

export async function setRestaurantPlanAction(
  restaurantId: string,
  plan: string,
): Promise<AdminMutationResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Unauthorized." };
  if (!restaurantId || !isPlanId(plan)) return { ok: false, error: "Invalid plan selected." };

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);
      await tx
        .update(restaurants)
        .set({ plan, updatedAt: new Date() })
        .where(eq(restaurants.id, restaurantId));
    });

    await recordAuditLog({
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "restaurant.plan_updated_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: { plan },
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/restaurants/${restaurantId}`);
    return { ok: true };
  } catch (err) {
    console.error("[admin] setRestaurantPlanAction failed", err);
    return { ok: false, error: "Could not update subscription plan." };
  }
}

export async function moveRestaurantToBinAction(restaurantId: string): Promise<AdminMutationResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Unauthorized." };
  if (!restaurantId) return { ok: false, error: "Missing restaurant ID." };

  try {
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);
      await tx
        .update(restaurants)
        .set({ deletedAt: now, active: false, updatedAt: now })
        .where(and(eq(restaurants.id, restaurantId), isNull(restaurants.deletedAt)));
    });

    await recordAuditLog({
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "restaurant.trashed_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: { deletedAt: now.toISOString() },
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/restaurants/${restaurantId}`);
    return { ok: true };
  } catch (err) {
    console.error("[admin] moveRestaurantToBinAction failed", err);
    return { ok: false, error: "Could not move restaurant to the Bin." };
  }
}

export async function restoreRestaurantAction(restaurantId: string): Promise<AdminMutationResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Unauthorized." };
  if (!restaurantId) return { ok: false, error: "Missing restaurant ID." };

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);
      await tx
        .update(restaurants)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(eq(restaurants.id, restaurantId), isNotNull(restaurants.deletedAt)));
    });

    await recordAuditLog({
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "restaurant.restored_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: { restored: true },
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/restaurants/${restaurantId}`);
    return { ok: true };
  } catch (err) {
    console.error("[admin] restoreRestaurantAction failed", err);
    return { ok: false, error: "Could not restore restaurant from the Bin." };
  }
}

export async function permanentlyDeleteRestaurantAction(
  restaurantId: string,
): Promise<AdminMutationResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Unauthorized." };
  if (!restaurantId) return { ok: false, error: "Missing restaurant ID." };

  try {
    let deletedRestaurantName: string | null = null;

    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);

      const [trashed] = await tx
        .select({ id: restaurants.id, name: restaurants.name })
        .from(restaurants)
        .where(and(eq(restaurants.id, restaurantId), isNotNull(restaurants.deletedAt)))
        .limit(1);

      if (!trashed) {
        throw new Error("NOT_IN_BIN");
      }
      deletedRestaurantName = trashed.name;

      await tx.execute(sql`
        delete from order_items
        where order_id in (select id from orders where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`delete from order_events where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`
        delete from refunds
        where restaurant_id = ${restaurantId}
           or bill_id in (select id from bills where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`
        delete from payments
        where restaurant_id = ${restaurantId}
           or bill_id in (select id from bills where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`delete from payment_intents where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_redemptions where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_bill_links where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_transactions where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_rewards where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_customers where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from loyalty_settings where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from bills where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from orders where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from waiter_calls where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from table_sessions where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from reservations where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from menu_items where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from categories where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from tables where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from areas where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from device_heartbeats where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from device_tokens where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from device_pairing_codes where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from devices where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from notifications where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from app_documents where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from staff_attendance where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from staff_invites where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`
        delete from password_reset_tokens
        where user_id in (select id from users where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`
        delete from notification_prefs
        where user_id in (select id from users where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`
        delete from sessions
        where restaurant_id = ${restaurantId}
           or user_id in (select id from users where restaurant_id = ${restaurantId})
      `);
      await tx.execute(sql`delete from users where restaurant_id = ${restaurantId}`);
      await tx.execute(sql`delete from ledger_entries where business_id = ${restaurantId}`);
      await tx.execute(sql`delete from ledger_journals where business_id = ${restaurantId}`);
      await tx.execute(sql`delete from ledger_balances where business_id = ${restaurantId}`);
      await tx.execute(sql`delete from pots where business_id = ${restaurantId}`);
      await tx.execute(sql`delete from audit_logs where restaurant_id = ${restaurantId}`);

      await tx.delete(restaurants).where(eq(restaurants.id, restaurantId));
    });

    await recordAuditLog({
      restaurantId: null,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "restaurant.permanently_deleted_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: { deletedRestaurantId: restaurantId, deletedRestaurantName },
    });

    revalidatePath("/admin");
    revalidatePath(`/admin/restaurants/${restaurantId}`);
    return { ok: true };
  } catch (err) {
    if ((err as Error).message === "NOT_IN_BIN") {
      return { ok: false, error: "Only restaurants already in Trash / Bin can be permanently deleted." };
    }
    console.error("[admin] permanentlyDeleteRestaurantAction failed", err);
    return { ok: false, error: "Could not permanently delete restaurant." };
  }
}