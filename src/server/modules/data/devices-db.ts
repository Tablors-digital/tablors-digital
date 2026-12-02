import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";

import { db, withAuthDb } from "@/server/db/client";
import { devices, leads } from "@/server/db/schema";
import type { Device, DemoLead } from "@/server/modules/demo-store/store";

/** A device that has not checked in within this window is shown offline. */
const OFFLINE_AFTER_MS =
  Math.max(10, Number(process.env.DEVICE_OFFLINE_THRESHOLD_SECONDS) || 90) * 1000;

function toEpochMs(value: Date | string | number | null | undefined): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Devices assigned to a table, in the existing UI shape. Online state is
 * derived from the last heartbeat so a device that stopped reporting cannot
 * stay "online" forever.
 */
export async function getDevicesDb(restaurantId: string): Promise<Device[]> {
  const rows = await db
    .select()
    .from(devices)
    .where(and(eq(devices.restaurantId, restaurantId), isNotNull(devices.tableId)))
    .orderBy(asc(devices.createdAt), asc(devices.deviceUid));

  const now = Date.now();
  return rows.map((d) => {
    const seen = d.lastSeenAt ? new Date(d.lastSeenAt).getTime() : null;
    const fresh = seen !== null && Number.isFinite(seen) && now - seen <= OFFLINE_AFTER_MS;
    return {
      id: d.id,
      tableId: d.tableId as string,
      online: d.status === "online" && fresh,
      // Unknown battery is reported as full, never as a false critical alert.
      batteryPercent: d.batteryPercent ?? 100,
      lastSeenMinutesAgo:
        seen === null || !Number.isFinite(seen)
          ? 24 * 60
          : Math.max(0, Math.floor((now - seen) / 60_000)),
    };
  });
}

type LeadRow = typeof leads.$inferSelect;

/** DB rows can hold null email/city/type; the UI type expects strings. */
function toDemoLead(row: LeadRow): DemoLead {
  return {
    id: row.id,
    restaurantName: row.restaurantName,
    ownerName: row.ownerName,
    phone: row.phone,
    email: row.email ?? "",
    city: row.city ?? "",
    tableCount: row.tableCount,
    restaurantType: row.restaurantType ?? "",
    receivedAt: toEpochMs(row.receivedAt) || Date.now(),
  };
}

/** Email, city and type are optional: the short demo form doesn't collect them. */
export type NewLead = Pick<
  DemoLead,
  "restaurantName" | "ownerName" | "phone" | "tableCount"
> &
  Partial<Pick<DemoLead, "email" | "city" | "restaurantType">>;

export async function recordLeadDb(lead: NewLead): Promise<DemoLead> {
  const [row] = await db
    .insert(leads)
    .values({
      id: `lead_${randomUUID()}`,
      restaurantName: lead.restaurantName,
      ownerName: lead.ownerName,
      phone: lead.phone,
      email: lead.email || null,
      city: lead.city || null,
      tableCount: lead.tableCount,
      restaurantType: lead.restaurantType || null,
    })
    .returning();
  if (!row) throw new Error("Lead insert returned no row.");
  return toDemoLead(row);
}

/** Capped so /admin never loads an unbounded table. */
export async function getLeadsDb(limit = 100): Promise<DemoLead[]> {
  const rows = await db.select().from(leads).orderBy(desc(leads.receivedAt)).limit(limit);
  return rows.map(toDemoLead);
}

/** Permanently removes one demo request. Returns false if it was already gone. */
export async function deleteLeadDb(id: string): Promise<boolean> {
  const rows = await withAuthDb((tx) =>
    tx.delete(leads).where(eq(leads.id, id)).returning({ id: leads.id }),
  );
  return rows.length > 0;
}