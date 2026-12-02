import "server-only";

import { randomBytes } from "crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  categories,
  devices,
  restaurantTables,
  restaurants,
  users,
} from "@/server/db/schema";
import { hashPassword } from "@/server/modules/auth/password";
import { recordAuditLog } from "@/server/modules/tenant/context";
import { isPlanId, MAX_DEVICES, MAX_TABLES, PLANS } from "./plans";

export type OnboardAccountSummary = {
  username: string;
  email: string;
  password: string;
};

export type OnboardedCredentials = {
  restaurantId: string;
  restaurantCode: string;
  restaurantName: string;
  plan: string;
  tablesCreated: number;
  devicesProvisioned: number;
  owner: OnboardAccountSummary;
  kitchen: OnboardAccountSummary;
};

export type OnboardResult =
  | { ok: true; credentials: OnboardedCredentials }
  | { ok: false; error: string };

export type OnboardInput = {
  restaurantName: string;
  ownerName: string;
  email: string;
  phone?: string;
  city?: string;
  address?: string;
  tableCount: number;
  devicesNeeded: number;
  plan: string;
  ownerUsername?: string;
  ownerPassword: string;
  kitchenUsername?: string;
  kitchenPassword: string;
};

export type AdminActor = {
  userId: string;
  role: string;
  email?: string | null;
};

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "tenant"
  );
}

function makeCode(prefix: string): string {
  const token = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${token}`;
}

function validatePassword(pw: string, label: string): string | null {
  if (pw.length < 8) return `${label} password must be at least 8 characters.`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
    return `${label} password must include at least one letter and one number.`;
  }
  return null;
}

export async function onboardRestaurant(
  input: OnboardInput,
  actor: AdminActor,
): Promise<OnboardResult> {
  const restaurantName = input.restaurantName.trim();
  const ownerName = input.ownerName.trim();
  const email = input.email.trim().toLowerCase();
  const phone = (input.phone ?? "").trim() || null;
  const city = (input.city ?? "").trim() || null;
  const address = (input.address ?? "").trim() || null;
  const planId = isPlanId(input.plan) ? input.plan : PLANS[0]?.id ?? "starter";

  if (!restaurantName) return { ok: false, error: "Restaurant name is required." };
  if (!ownerName) return { ok: false, error: "Owner full name is required." };
  if (!email || !email.includes("@")) return { ok: false, error: "Valid owner email is required." };

  const ownerPwErr = validatePassword(input.ownerPassword, "Owner");
  if (ownerPwErr) return { ok: false, error: ownerPwErr };

  const kitchenPwErr = validatePassword(input.kitchenPassword, "Kitchen");
  if (kitchenPwErr) return { ok: false, error: kitchenPwErr };

  const tableCount = Math.max(
    0,
    Math.min(MAX_TABLES, Number.isFinite(input.tableCount) ? Math.floor(input.tableCount) : 0),
  );
  const devicesNeeded = Math.max(
    0,
    Math.min(MAX_DEVICES, Number.isFinite(input.devicesNeeded) ? Math.floor(input.devicesNeeded) : 0),
  );

  const baseSlug = slugify(restaurantName);
  const restaurantId = `rest_${baseSlug}_${randomBytes(3).toString("hex")}`;
  const restaurantCode = makeCode("TBL");

  const ownerUsername =
    (input.ownerUsername ?? "").trim() || `${baseSlug}_owner_${randomBytes(2).toString("hex")}`;
  const kitchenUsername =
    (input.kitchenUsername ?? "").trim() || `${baseSlug}_kitchen_${randomBytes(2).toString("hex")}`;

  const ownerUserId = `usr_${randomBytes(8).toString("hex")}`;
  const kitchenUserId = `usr_${randomBytes(8).toString("hex")}`;
  const kitchenEmail = `kitchen+${baseSlug}@${email.split("@")[1] ?? "tablors.local"}`;

  try {
    const [ownerPasswordHash, kitchenPasswordHash] = await Promise.all([
      hashPassword(input.ownerPassword),
      hashPassword(input.kitchenPassword),
    ]);

    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);

      await tx.insert(restaurants).values({
        id: restaurantId,
        code: restaurantCode,
        name: restaurantName,
        ownerName,
        email,
        phone,
        city,
        address,
        plan: planId,
        devicesNeeded,
        active: true,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await tx.insert(categories).values({
        id: `cat_${randomBytes(8).toString("hex")}`,
        restaurantId,
        name: "Mains",
        sortOrder: 1,
      });

      if (tableCount > 0) {
        const tableRows = Array.from({ length: tableCount }, (_, idx) => ({
          id: `tbl_${restaurantId}_${idx + 1}`,
          restaurantId,
          areaId: null,
          label: `T${idx + 1}`,
          number: idx + 1,
          status: "available" as const,
        }));
        await tx.insert(restaurantTables).values(tableRows);
      }

      if (devicesNeeded > 0) {
        const deviceRows = Array.from({ length: devicesNeeded }, (_, idx) => ({
          id: `dev_${randomBytes(8).toString("hex")}`,
          restaurantId,
          deviceUid: `DEV-${restaurantCode}-${String(idx + 1).padStart(2, "0")}`,
          secretHash: null,
          tableId: idx < tableCount ? `tbl_${restaurantId}_${idx + 1}` : null,
          status: "offline" as const,
          batteryPercent: null,
          firmwareVersion: null,
          signal: null,
          lastSeenAt: null,
          lastSyncAt: null,
        }));
        await tx.insert(devices).values(deviceRows);
      }

      await tx.insert(users).values([
        {
          id: ownerUserId,
          restaurantId,
          name: ownerName,
          email,
          username: ownerUsername,
          role: "owner",
          passwordHash: ownerPasswordHash,
          active: true,
        },
        {
          id: kitchenUserId,
          restaurantId,
          name: `${restaurantName} Kitchen`,
          email: kitchenEmail,
          username: kitchenUsername,
          role: "kitchen",
          passwordHash: kitchenPasswordHash,
          active: true,
        },
      ]);
    });

    await recordAuditLog({
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "restaurant.onboarded_by_admin",
      targetType: "restaurant",
      targetId: restaurantId,
      metadata: {
        plan: planId,
        tablesCreated: tableCount,
        devicesProvisioned: devicesNeeded,
      },
    });

    return {
      ok: true,
      credentials: {
        restaurantId,
        restaurantCode,
        restaurantName,
        plan: planId,
        tablesCreated: tableCount,
        devicesProvisioned: devicesNeeded,
        owner: {
          username: ownerUsername,
          email,
          password: input.ownerPassword,
        },
        kitchen: {
          username: kitchenUsername,
          email: kitchenEmail,
          password: input.kitchenPassword,
        },
      },
    };
  } catch (err) {
    console.error("[admin] onboardRestaurant failed", err);
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return {
        ok: false,
        error: "A restaurant or account with that email, code, or username already exists.",
      };
    }
    return {
      ok: false,
      error: "Failed to provision restaurant tenant. Please check database constraints and try again.",
    };
  }
}

export async function getRestaurantById(id: string) {
  const rows = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
  return rows[0] ?? null;
}