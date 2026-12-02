import "server-only";

import { sql } from "drizzle-orm";
import { db, withAuthDb } from "@/server/db/client";

/**
 * Super-admin read models that sit next to overview.ts.
 *
 * Deliberately NOT touched here (owner-parity visibility excludes them):
 *   - financial pots / pods / loyalty-free ledgers other than loyalty points
 *   - staff records (staff, attendance, salary, audit trail)
 *   - users rows other than the owner/kitchen login accounts (see overview.ts)
 */

const OFFLINE_AFTER_SECS = Math.max(10, Number(process.env.DEVICE_OFFLINE_THRESHOLD_SECONDS) || 90);

export const TABLES_TABLE = "tables";
export const CATEGORIES_TABLE = "categories";
export const MENU_ITEMS_TABLE = "menu_items";

/* ───────────────────────── Platform activity (Overview) ───────────────────────── */

export type ActivityOrder = {
  id: string;
  orderNo: number | null;
  restaurantId: string;
  restaurantName: string;
  tableId: string | null;
  status: string;
  itemCount: number;
  totalPaise: number;
  createdAt: Date;
};

export type ActivityPayment = {
  restaurantId: string;
  restaurantName: string;
  totalPaise: number;
  paidAt: Date;
};

export type ActivityDevice = {
  deviceUid: string;
  restaurantId: string;
  restaurantName: string;
  tableId: string | null;
  batteryPercent: number | null;
  lastSeenAt: Date | null;
};

export type PlatformActivity = {
  recentOrders: ActivityOrder[];
  recentPayments: ActivityPayment[];
  offlineDevices: ActivityDevice[];
};

export async function getPlatformActivity(): Promise<PlatformActivity> {
  return withAuthDb(async (tx) => {
    const orderRows = (await tx.execute(sql`
      select o.id, o.order_no as "orderNo", o.restaurant_id as "restaurantId", r.name as "restaurantName",
             o.table_id as "tableId", o.status, o.created_at as "createdAt",
             agg."itemCount", agg."totalPaise"
      from (
        select o.id, o.order_no, o.restaurant_id, o.table_id, o.status, o.created_at
        from orders o
        where exists (select 1 from restaurants r where r.id = o.restaurant_id and r.deleted_at is null)
        order by o.created_at desc
        limit 8
      ) o
      join restaurants r on r.id = o.restaurant_id
      left join lateral (
        select coalesce(sum(oi.qty), 0)::int as "itemCount",
               coalesce(sum(oi.qty * oi.price_paise), 0)::bigint as "totalPaise"
        from order_items oi where oi.order_id = o.id
      ) agg on true
      order by o.created_at desc
    `)) as unknown as Record<string, unknown>[];

    const paymentRows = (await tx.execute(sql`
      select b.restaurant_id as "restaurantId", r.name as "restaurantName",
             b.total_paise as "totalPaise", b.paid_at as "paidAt"
      from bills b
      join restaurants r on r.id = b.restaurant_id and r.deleted_at is null
      where b.paid_at is not null
      order by b.paid_at desc
      limit 6
    `)) as unknown as Record<string, unknown>[];

    const deviceRows = (await tx.execute(sql`
      select d.device_uid as "deviceUid", d.restaurant_id as "restaurantId", r.name as "restaurantName",
             d.table_id as "tableId", d.battery_percent as "batteryPercent", d.last_seen_at as "lastSeenAt"
      from devices d
      join restaurants r on r.id = d.restaurant_id and r.deleted_at is null
      where not (d.status = 'online'
        and d.last_seen_at > now() - make_interval(secs => ${OFFLINE_AFTER_SECS}::double precision))
      order by d.last_seen_at desc nulls last
      limit 6
    `)) as unknown as Record<string, unknown>[];

    return {
      recentOrders: Array.from(orderRows, (r) => ({
        id: String(r.id),
        orderNo: r.orderNo == null ? null : Number(r.orderNo),
        restaurantId: String(r.restaurantId),
        restaurantName: String(r.restaurantName),
        tableId: r.tableId == null ? null : String(r.tableId),
        status: String(r.status),
        itemCount: Number(r.itemCount),
        totalPaise: Number(r.totalPaise),
        createdAt: new Date(r.createdAt as string | Date),
      })),
      recentPayments: Array.from(paymentRows, (r) => ({
        restaurantId: String(r.restaurantId),
        restaurantName: String(r.restaurantName),
        totalPaise: Number(r.totalPaise),
        paidAt: new Date(r.paidAt as string | Date),
      })),
      offlineDevices: Array.from(deviceRows, (r) => ({
        deviceUid: String(r.deviceUid),
        restaurantId: String(r.restaurantId),
        restaurantName: String(r.restaurantName),
        tableId: r.tableId == null ? null : String(r.tableId),
        batteryPercent: r.batteryPercent == null ? null : Number(r.batteryPercent),
        lastSeenAt: r.lastSeenAt ? new Date(r.lastSeenAt as string | Date) : null,
      })),
    };
  });
}

/* ───────────────────────── Tables + menu (restaurant detail) ───────────────────────── */

export type CatalogTable = { id: string; label: string; status: string | null; capacity: number | null };
export type CatalogItem = {
  id: string;
  name: string;
  code: string | null;
  pricePaise: number | null;
  available: boolean | null;
};
export type CatalogCategory = { id: string; name: string; items: CatalogItem[] };

export type RestaurantCatalog = {
  tables: CatalogTable[];
  categories: CatalogCategory[];
  totalItems: number;
  warnings: string[];
};

async function safeRows(tableName: string, restaurantId: string): Promise<Record<string, unknown>[] | null> {
  try {
    const rows = (await db.execute(sql`
      select to_jsonb(t) as row
      from ${sql.identifier(tableName)} t
      where t.restaurant_id = ${restaurantId}
      limit 2000
    `)) as unknown as { row: Record<string, unknown> }[];
    return Array.from(rows, (r) => r.row);
  } catch {
    return null;
  }
}

const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const bool = (...vs: unknown[]): boolean | null => {
  for (const v of vs) if (typeof v === "boolean") return v;
  return null;
};

export async function getRestaurantCatalog(restaurantId: string): Promise<RestaurantCatalog> {
  const [tableRows, categoryRows, itemRows] = await Promise.all([
    safeRows(TABLES_TABLE, restaurantId),
    safeRows(CATEGORIES_TABLE, restaurantId),
    safeRows(MENU_ITEMS_TABLE, restaurantId),
  ]);

  const warnings: string[] = [];
  if (tableRows === null) warnings.push(`Could not read table "${TABLES_TABLE}" — check TABLES_TABLE in activity.ts.`);
  if (categoryRows === null) warnings.push(`Could not read table "${CATEGORIES_TABLE}" — check CATEGORIES_TABLE in activity.ts.`);
  if (itemRows === null) warnings.push(`Could not read table "${MENU_ITEMS_TABLE}" — check MENU_ITEMS_TABLE in activity.ts.`);

  const tables: CatalogTable[] = (tableRows ?? []).map((r) => ({
    id: String(r.id),
    label: str(r.label) ?? str(r.name) ?? str(r.table_no) ?? str(r.number) ?? String(r.id),
    status: str(r.status),
    capacity: num(r.capacity ?? r.seats),
  }));

  const byId = new Map<string, CatalogCategory>();
  for (const c of categoryRows ?? []) {
    byId.set(String(c.id), { id: String(c.id), name: str(c.name) ?? "Unnamed category", items: [] });
  }
  const loose: CatalogCategory = { id: "__none__", name: "Uncategorised", items: [] };

  for (const i of itemRows ?? []) {
    const item: CatalogItem = {
      id: String(i.id),
      name: str(i.name) ?? "Unnamed item",
      code: str(i.code ?? i.item_code),
      pricePaise: num(i.price_paise),
      available: bool(i.available, i.is_available, i.active),
    };
    const bucket = (i.category_id != null && byId.get(String(i.category_id))) || loose;
    bucket.items.push(item);
  }

  const categories = [...byId.values(), ...(loose.items.length ? [loose] : [])];
  return { tables, categories, totalItems: (itemRows ?? []).length, warnings };
}