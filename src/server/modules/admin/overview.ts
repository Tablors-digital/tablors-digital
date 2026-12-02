import "server-only";

import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  bills,
  devices,
  orderItems,
  orders,
  restaurants,
  users,
} from "@/server/db/schema";
import { getLoyaltyStatsDb, listCustomersDb } from "@/server/modules/loyalty-db/db-loyalty";

const OFFLINE_AFTER_MS = Math.max(10, Number(process.env.DEVICE_OFFLINE_THRESHOLD_SECONDS) || 90) * 1000;

function startOfTodayIst(): Date {
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 5.5 * 3600_000);
}

export type PlatformKpis = {
  restaurantsTotal: number;
  restaurantsActive: number;
  restaurantsTrashed: number;
  ordersToday: number;
  ordersTotal: number;
  salesTodayPaise: number;
  salesTotalPaise: number;
  devicesProvisioned: number;
  devicesOnline: number;
  devicesRequested: number;
  loyaltyMembers: number;
  loyaltyPointsOutstanding: number;
  planMix: Record<string, number>;
};

export type RestaurantSummary = {
  id: string;
  code: string | null;
  name: string;
  ownerName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  plan: string;
  active: boolean;
  devicesNeeded: number;
  createdAt: Date;
  deletedAt: Date | null;
  ownerUsername: string | null;
  kitchenUsername: string | null;
  kitchenActive: boolean | null;
  ordersToday: number;
  ordersTotal: number;
  salesTodayPaise: number;
  salesTotalPaise: number;
  devicesTotal: number;
  devicesOnline: number;
  loyaltyMembers: number;
  loyaltyPointsOutstanding: number;
};

type SummaryRow = {
  id: string;
  code: string | null;
  name: string;
  ownerName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  plan: string;
  active: boolean;
  devicesNeeded: number | string;
  createdAt: string | Date;
  deletedAt: string | Date | null;
  ownerUsername: string | null;
  kitchenUsername: string | null;
  kitchenActive: boolean | null;
  ordersToday: number | string;
  ordersTotal: number | string;
  salesTodayPaise: number | string;
  salesTotalPaise: number | string;
  devicesTotal: number | string;
  devicesOnline: number | string;
  loyaltyMembers: number | string;
  loyaltyPointsOutstanding: number | string;
};


const LIVE_LIMIT = 200;
const TRASH_LIMIT = 50;

export async function getPlatformKpis(): Promise<PlatformKpis> {
  const todayIso = startOfTodayIst().toISOString();
  const offlineSecs = OFFLINE_AFTER_MS / 1000;
  const live = sql`restaurant_id in (select id from restaurants where deleted_at is null)`;

  type Row = Record<string, number | string | boolean>;

  // 2 queries total (was 5) to keep the pool from starving.
  const [rRows, fRows] = await Promise.all([
    db.execute(sql`
      select plan, (deleted_at is not null) as trashed, active,
             count(*)::int as n, coalesce(sum(devices_needed), 0)::int as needed
      from restaurants group by 1, 2, 3
    `) as unknown as Promise<Row[]>,
    db.execute(sql`
      select
        (select count(*) from orders where ${live})::int as "ordersTotal",
        (select count(*) from orders where created_at >= ${todayIso}::timestamptz and ${live})::int as "ordersToday",
        (select coalesce(sum(total_paise), 0) from bills where paid_at is not null and ${live})::bigint as "salesTotalPaise",
        (select coalesce(sum(total_paise), 0) from bills where paid_at >= ${todayIso}::timestamptz and ${live})::bigint as "salesTodayPaise",
        (select count(*) from devices where ${live})::int as "devicesProvisioned",
        (select count(*) from devices
           where status = 'online'
             and last_seen_at > now() - make_interval(secs => ${offlineSecs}::double precision)
             and ${live})::int as "devicesOnline",
        (select count(*) from loyalty_customers where ${live})::int as "loyaltyMembers",
        (select coalesce(sum(points), 0) from loyalty_transactions where ${live})::bigint as "loyaltyPointsOutstanding"
    `) as unknown as Promise<Row[]>,
  ]);

  let restaurantsTotal = 0, restaurantsActive = 0, restaurantsTrashed = 0, devicesRequested = 0;
  const planMix: Record<string, number> = {};
  for (const r of Array.from(rRows)) {
    const n = Number(r.n);
    if (r.trashed) { restaurantsTrashed += n; continue; }
    restaurantsTotal += n;
    if (r.active) restaurantsActive += n;
    devicesRequested += Number(r.needed);
    planMix[String(r.plan)] = (planMix[String(r.plan)] ?? 0) + n;
  }
  const f = Array.from(fRows)[0];

  return {
    restaurantsTotal,
    restaurantsActive,
    restaurantsTrashed,
    ordersToday: Number(f.ordersToday),
    ordersTotal: Number(f.ordersTotal),
    salesTodayPaise: Number(f.salesTodayPaise),
    salesTotalPaise: Number(f.salesTotalPaise),
    devicesProvisioned: Number(f.devicesProvisioned),
    devicesOnline: Number(f.devicesOnline),
    devicesRequested,
    loyaltyMembers: Number(f.loyaltyMembers),
    loyaltyPointsOutstanding: Number(f.loyaltyPointsOutstanding),
    planMix,
  };
}

/** ONE query for both live + trash (capped). Replaces two separate listRestaurantSummaries calls. */
export async function listAllRestaurantSummaries(): Promise<{
  live: RestaurantSummary[];
  trash: RestaurantSummary[];
}> {
  const todayIso = startOfTodayIst().toISOString();
  const offlineSecs = OFFLINE_AFTER_MS / 1000;
  const cols = sql`id, code, name, owner_name, email, phone, city, address, plan, active, devices_needed, created_at, deleted_at`;
  const inRs = sql`restaurant_id in (select id from rs)`;

  const rows = (await db.execute(sql`
    with rs as (
      (select ${cols} from restaurants where deleted_at is null order by created_at desc limit ${sql.raw(String(LIVE_LIMIT))})
      union all
      (select ${cols} from restaurants where deleted_at is not null order by deleted_at desc limit ${sql.raw(String(TRASH_LIMIT))})
    )
    select
      r.id, r.code, r.name, r.owner_name as "ownerName", r.email, r.phone, r.city, r.address,
      r.plan, r.active, r.devices_needed as "devicesNeeded",
      r.created_at as "createdAt", r.deleted_at as "deletedAt",
      u.owner_username   as "ownerUsername",
      u.kitchen_username as "kitchenUsername",
      u.kitchen_active   as "kitchenActive",
      coalesce(o.today, 0)  as "ordersToday",
      coalesce(o.total, 0)  as "ordersTotal",
      coalesce(b.today, 0)  as "salesTodayPaise",
      coalesce(b.total, 0)  as "salesTotalPaise",
      coalesce(d.total, 0)  as "devicesTotal",
      coalesce(d.online, 0) as "devicesOnline",
      coalesce(m.n, 0)      as "loyaltyMembers",
      coalesce(p.total, 0)  as "loyaltyPointsOutstanding"
    from rs r
    left join (
      select restaurant_id,
        max(username) filter (where role = 'owner') as owner_username,
        max(username) filter (where role = 'kitchen') as kitchen_username,
        bool_or(active) filter (where role = 'kitchen') as kitchen_active
      from users where role in ('owner', 'kitchen') and ${inRs} group by restaurant_id
    ) u on u.restaurant_id = r.id
    left join (
      select restaurant_id, count(*)::int as total,
             (count(*) filter (where created_at >= ${todayIso}::timestamptz))::int as today
      from orders where ${inRs} group by restaurant_id
    ) o on o.restaurant_id = r.id
    left join (
      select restaurant_id, coalesce(sum(total_paise), 0)::bigint as total,
             coalesce(sum(total_paise) filter (where paid_at >= ${todayIso}::timestamptz), 0)::bigint as today
      from bills where paid_at is not null and ${inRs} group by restaurant_id
    ) b on b.restaurant_id = r.id
    left join (
      select restaurant_id, count(*)::int as total,
             (count(*) filter (where status = 'online'
                and last_seen_at > now() - make_interval(secs => ${offlineSecs}::double precision)))::int as online
      from devices where ${inRs} group by restaurant_id
    ) d on d.restaurant_id = r.id
    left join (
      select restaurant_id, count(*)::int as n from loyalty_customers where ${inRs} group by restaurant_id
    ) m on m.restaurant_id = r.id
    left join (
      select restaurant_id, coalesce(sum(points), 0)::bigint as total
      from loyalty_transactions where ${inRs} group by restaurant_id
    ) p on p.restaurant_id = r.id
    order by r.created_at desc
  `)) as unknown as SummaryRow[];

  const all: RestaurantSummary[] = Array.from(rows, (r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    ownerName: r.ownerName,
    email: r.email,
    phone: r.phone,
    city: r.city,
    address: r.address,
    plan: r.plan,
    active: r.active,
    devicesNeeded: Number(r.devicesNeeded),
    createdAt: new Date(r.createdAt),
    deletedAt: r.deletedAt ? new Date(r.deletedAt) : null,
    ownerUsername: r.ownerUsername,
    kitchenUsername: r.kitchenUsername,
    kitchenActive: r.kitchenActive,
    ordersToday: Number(r.ordersToday),
    ordersTotal: Number(r.ordersTotal),
    salesTodayPaise: Number(r.salesTodayPaise),
    salesTotalPaise: Number(r.salesTotalPaise),
    devicesTotal: Number(r.devicesTotal),
    devicesOnline: Number(r.devicesOnline),
    loyaltyMembers: Number(r.loyaltyMembers),
    loyaltyPointsOutstanding: Number(r.loyaltyPointsOutstanding),
  }));

  return {
    live: all.filter((r) => !r.deletedAt),
    trash: all.filter((r) => r.deletedAt).sort((a, b) => b.deletedAt!.getTime() - a.deletedAt!.getTime()),
  };
}

/** Back-compat for any other callers. */
export async function listRestaurantSummaries(scope: "live" | "trash" = "live"): Promise<RestaurantSummary[]> {
  const { live, trash } = await listAllRestaurantSummaries();
  return scope === "trash" ? trash : live;
}

export type AdminOrderRow = {
  id: string;
  orderNo: number | null;
  tableId: string;
  status: string;
  itemCount: number;
  totalPaise: number;
  createdAt: Date;
};

export type RestaurantDetail = {
  restaurant: typeof restaurants.$inferSelect;
  accounts: { username: string | null; role: string; active: boolean }[];
  sales: { todayPaise: number; last7DaysPaise: number; totalPaise: number; paidBills: number };
  orders: AdminOrderRow[];
  devices: { id: string; deviceUid: string; tableId: string | null; status: string; online: boolean; batteryPercent: number | null; lastSeenAt: Date | null }[];
  loyalty: {
    stats: Awaited<ReturnType<typeof getLoyaltyStatsDb>>;
    members: { id: string; phone: string; status: string; balance: number; createdAt: Date }[];
  };
};

export async function getRestaurantDetail(restaurantId: string): Promise<RestaurantDetail | null> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant) return null;

  const today = startOfTodayIst();
  const weekAgo = new Date(today.getTime() - 6 * 86_400_000);
  const todayIso = today.toISOString();
  const weekAgoIso = weekAgo.toISOString();

  const [accounts, salesRows, orderRows, deviceRows, loyaltyStats, members] = await Promise.all([
    db
      .select({ username: users.username, role: users.role, active: users.active })
      .from(users)
      .where(and(eq(users.restaurantId, restaurantId), inArray(users.role, ["owner", "kitchen"]))),
    db
      .select({
        total: sql<number>`coalesce(sum(${bills.totalPaise}), 0)::bigint`,
        today: sql<number>`coalesce(sum(${bills.totalPaise}) filter (where ${bills.paidAt} >= ${todayIso}::timestamptz), 0)::bigint`,
        week: sql<number>`coalesce(sum(${bills.totalPaise}) filter (where ${bills.paidAt} >= ${weekAgoIso}::timestamptz), 0)::bigint`,
        n: sql<number>`count(*)::int`,
      })
      .from(bills)
      .where(and(eq(bills.restaurantId, restaurantId), isNotNull(bills.paidAt))),
    db
      .select({
        id: orders.id,
        orderNo: orders.orderNo,
        tableId: orders.tableId,
        status: orders.status,
        createdAt: orders.createdAt,
        itemCount: sql<number>`coalesce(sum(${orderItems.qty}), 0)::int`,
        totalPaise: sql<number>`coalesce(sum(${orderItems.qty} * ${orderItems.pricePaise}), 0)::bigint`,
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(eq(orders.restaurantId, restaurantId))
      .groupBy(orders.id)
      .orderBy(desc(orders.createdAt))
      .limit(100),
    db.select().from(devices).where(eq(devices.restaurantId, restaurantId)).orderBy(desc(devices.createdAt)),
    getLoyaltyStatsDb(restaurantId),
    listCustomersDb(restaurantId, 1000),
  ]);

  const now = Date.now();
  const sales = salesRows[0];
  return {
    restaurant,
    accounts: accounts.map((a) => ({ username: a.username, role: String(a.role), active: a.active })),
    sales: {
      todayPaise: Number(sales?.today ?? 0),
      last7DaysPaise: Number(sales?.week ?? 0),
      totalPaise: Number(sales?.total ?? 0),
      paidBills: sales?.n ?? 0,
    },
    orders: orderRows.map((r) => ({
      id: r.id,
      orderNo: r.orderNo,
      tableId: r.tableId,
      status: String(r.status),
      itemCount: r.itemCount,
      totalPaise: Number(r.totalPaise),
      createdAt: r.createdAt,
    })),
    devices: deviceRows.map((d) => ({
      id: d.id,
      deviceUid: d.deviceUid,
      tableId: d.tableId,
      status: String(d.status),
      online: d.status === "online" && d.lastSeenAt !== null && now - d.lastSeenAt.getTime() <= OFFLINE_AFTER_MS,
      batteryPercent: d.batteryPercent,
      lastSeenAt: d.lastSeenAt,
    })),
    loyalty: {
      stats: loyaltyStats,
      members: members.map((m) => ({ id: m.id, phone: m.phone, status: m.status, balance: m.balance, createdAt: m.createdAt })),
    },
  };
}

export const formatInr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);