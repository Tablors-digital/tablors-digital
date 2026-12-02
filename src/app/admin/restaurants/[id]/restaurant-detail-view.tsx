"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

/* ------------------------------------------------------------------ */
/* Props (all serializable: dates are ISO strings, money is in paise)  */
/* ------------------------------------------------------------------ */

export type OrderRow = {
  id: string;
  orderNo: number | null;
  tableId: string;
  status: string;
  itemCount: number;
  totalPaise: number;
  createdAt: string;
};

export type DeviceRow = {
  id: string;
  deviceUid: string;
  tableId: string | null;
  online: boolean;
  batteryPercent: number | null;
  lastSeenAt: string | null;
};

export type MemberRow = {
  id: string;
  phone: string;
  balance: number;
  status: string;
  createdAt: string;
};

export type AccountRow = {
  role: string;
  username: string | null;
  active: boolean;
};

export type RestaurantDetailViewProps = {
  restaurant: {
    id: string;
    name: string;
    code?: string | null;
    city?: string | null;
    ownerName?: string | null;
  };
  sales: { todayPaise: number; last7DaysPaise: number; totalPaise: number; paidBills: number };
  orders: OrderRow[];
  devices: DeviceRow[];
  loyalty: {
    stats: { members: number; outstanding: number; issued: number; redeemed: number };
    members: MemberRow[];
  };
  accounts: AccountRow[];
  orderLimit?: number;
};

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const formatInr = (paise: number) => inr.format(paise / 100);
const num = (n: number) => n.toLocaleString("en-IN");

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});
const fmtDate = (iso: string) => dateFmt.format(new Date(iso));

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------------ */
/* Shared styles (Owner Portal tokens; lime #d7fe3b = --radium-green)  */
/* ------------------------------------------------------------------ */

const panel = "rounded-xl border border-zinc-800 bg-zinc-950";
const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-[#d7fe3b]";
const micro = "text-[10px] font-semibold uppercase tracking-widest";
const th = `px-5 py-3 ${micro} text-zinc-400`;
const td = "px-5 py-3.5 text-zinc-400";
const rowHover = "hover:bg-zinc-900/60";

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

const LIME = "#d7fe3b";
const GREEN = "#4ade80";
const RED = "#f87171";
const NEUTRAL = "#a1a1aa";

const STATUS_TONE: Record<string, string> = {
  new: LIME,
  billed: GREEN,
  cancelled: RED,
  active: LIME,
  disabled: RED,
  online: LIME,
  offline: NEUTRAL,
};

function Badge({ text, tone }: { text: string; tone?: string }) {
  const color = tone ?? STATUS_TONE[text.toLowerCase()] ?? NEUTRAL;
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
      style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
    >
      <span
        className="size-1.5 rounded-full"
        style={{ background: color, boxShadow: color === LIME ? "0 0 8px rgba(215,254,59,0.9)" : undefined }}
        aria-hidden="true"
      />
      {text}
    </span>
  );
}

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-10 scroll-mt-6">
      <h2 id={`${id}-h`} className="font-serif text-2xl font-bold tracking-tight text-zinc-50">
        {title}
      </h2>
      {note && <p className="mt-1 text-xs text-zinc-400">{note}</p>}
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-6 py-12 text-center text-sm text-zinc-500">{children}</p>;
}

function Battery({ percent }: { percent: number | null }) {
  if (percent == null) return <span className="text-zinc-500">Unknown</span>;
  const tone = percent < 20 ? RED : percent < 50 ? "#fbbf24" : LIME;
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span
        className="h-1.5 w-12 overflow-hidden rounded-full bg-zinc-900"
        role="img"
        aria-label={`Battery ${percent}%`}
      >
        <span className="block h-full rounded-full" style={{ width: `${percent}%`, background: tone }} />
      </span>
      {percent}%
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* View                                                                */
/* ------------------------------------------------------------------ */

export default function RestaurantDetailView({
  restaurant: r,
  sales,
  orders,
  devices,
  loyalty,
  accounts,
  orderLimit = 100,
}: RestaurantDetailViewProps) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");

  const statuses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of orders) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [orders]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, "");
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!q) return true;
      const no = o.orderNo ? String(o.orderNo) : o.id.slice(-6).toLowerCase();
      return no.includes(q) || o.tableId.toLowerCase().includes(q);
    });
  }, [orders, statusFilter, query]);

  const recentShare =
    sales.totalPaise > 0 ? Math.min(100, Math.round((sales.last7DaysPaise / sales.totalPaise) * 100)) : 0;
  const avgBillPaise = sales.paidBills > 0 ? sales.totalPaise / sales.paidBills : 0;
  const orderNo = (o: OrderRow) => (o.orderNo ? `#${o.orderNo}` : o.id.slice(-6));

  const onlineCount = devices.filter((d) => d.online).length;

  const nav = [
    ["orders", "Orders"],
    ["devices", "Devices"],
    ["loyalty", "Loyalty"],
    ["accounts", "Login accounts"],
  ] as const;

  return (
    <div className="min-h-screen overflow-x-hidden bg-black text-zinc-100">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8 sm:py-10">
        {/* ---------- Header ---------- */}
        <Link
          href="/admin"
          className={`inline-flex items-center gap-1.5 rounded text-sm text-zinc-400 transition hover:text-[#d7fe3b] ${focusRing}`}
        >
          <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          All restaurants
        </Link>

        <header className={`relative mt-5 flex flex-col gap-4 overflow-hidden p-6 sm:flex-row sm:items-start sm:justify-between sm:p-8 ${panel}`}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#d7fe3b] opacity-[0.08] blur-[80px]"
          />
          <div className="relative min-w-0">
            <p className={`${micro} text-zinc-500`}>Tenant detail</p>
            <h1
              className="mt-1 font-serif text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl"
              style={{ textShadow: "0 0 18px rgba(215,254,59,0.22)" }}
            >
              {r.name}
            </h1>
            <dl className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <div className="flex items-center gap-2">
                <dt className={`${micro} text-zinc-500`}>ID</dt>
                <dd>
                  <code className="rounded bg-black px-1.5 py-0.5 font-mono text-xs text-zinc-300 ring-1 ring-zinc-800">
                    {r.id}
                  </code>
                </dd>
              </div>
              {r.code && (
                <div className="flex items-center gap-2">
                  <dt className={`${micro} text-zinc-500`}>Code</dt>
                  <dd className="text-zinc-300">{r.code}</dd>
                </div>
              )}
              {r.city && (
                <div className="flex items-center gap-2">
                  <dt className={`${micro} text-zinc-500`}>City</dt>
                  <dd className="text-zinc-300">{r.city}</dd>
                </div>
              )}
              {r.ownerName && (
                <div className="flex items-center gap-2">
                  <dt className={`${micro} text-zinc-500`}>Owner</dt>
                  <dd className="text-zinc-300">{r.ownerName}</dd>
                </div>
              )}
            </dl>
          </div>

          <div
            className="relative inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#d7fe3b]"
            title="This page only shows data. Nothing here can be changed."
          >
            <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M1.5 8s2.3-4.5 6.5-4.5S14.5 8 14.5 8 12.2 12.5 8 12.5 1.5 8 1.5 8Z" strokeLinejoin="round" />
              <circle cx="8" cy="8" r="2" />
            </svg>
            View only
          </div>
        </header>

        {/* ---------- Jump links ---------- */}
        <nav aria-label="Sections" className="mt-6 flex flex-wrap gap-1.5">
          {nav.map(([id, text]) => (
            <a
              key={id}
              href={`#${id}`}
              className={`rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-[#d7fe3b]/40 hover:text-[#d7fe3b] ${focusRing}`}
            >
              {text}
            </a>
          ))}
        </nav>

        {/* ---------- Sales ---------- */}
        <section aria-label="Sales summary" className="mt-8 grid gap-5 lg:grid-cols-[1.35fr_1fr]">
          <div className={`${panel} p-5 shadow-[0_0_32px_rgba(215,254,59,0.04)] sm:p-6`}>
            <p className={`${micro} text-zinc-400`}>Sales in the last 7 days</p>
            <p className="mt-2 text-4xl font-bold tabular-nums tracking-tight text-[#d7fe3b] sm:text-5xl">
              {formatInr(sales.last7DaysPaise)}
            </p>
            <div className="mt-6">
              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900"
                role="img"
                aria-label={`${recentShare}% of all-time sales happened in the last 7 days`}
              >
                <div
                  className="h-full rounded-full bg-[#d7fe3b] shadow-[0_0_10px_rgba(215,254,59,0.5)]"
                  style={{ width: `${recentShare}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-zinc-400">
                {recentShare}% of all-time sales ({formatInr(sales.totalPaise)})
              </p>
            </div>
          </div>

          <dl className={`${panel} divide-y divide-zinc-900`}>
            {[
              { k: "Sales today", v: formatInr(sales.todayPaise), hint: undefined as string | undefined },
              { k: "Sales, all time", v: formatInr(sales.totalPaise), hint: "Paid bills only" },
              {
                k: "Paid bills",
                v: String(sales.paidBills),
                hint: avgBillPaise > 0 ? `${formatInr(avgBillPaise)} on average` : undefined,
              },
            ].map((row) => (
              <div key={row.k} className="flex items-baseline justify-between gap-4 px-5 py-4">
                <div>
                  <dt className={`${micro} text-zinc-400`}>{row.k}</dt>
                  {row.hint && <p className="mt-0.5 text-xs text-zinc-500">{row.hint}</p>}
                </div>
                <dd className="text-xl font-bold tabular-nums text-zinc-50">{row.v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ---------- Orders ---------- */}
        <Section
          id="orders"
          title="Recent orders"
          note={`${orders.length} ${orders.length === 1 ? "order" : "orders"}, latest ${orderLimit} shown`}
        >
          {orders.length > 0 && (
            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
                {[["all", orders.length] as const, ...statuses].map(([key, count]) => {
                  const active = statusFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(key)}
                      className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors ${focusRing} ${
                        active
                          ? "border-[#d7fe3b] bg-[#d7fe3b] font-semibold text-black shadow-[0_0_16px_rgba(215,254,59,0.25)]"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-[#d7fe3b]/40 hover:text-[#d7fe3b]"
                      }`}
                    >
                      {cap(key)} <span className="tabular-nums opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
              <label className="relative block">
                <span className="sr-only">Search by order number or table</span>
                <svg
                  viewBox="0 0 16 16"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                >
                  <circle cx="7" cy="7" r="4.5" />
                  <path d="m10.5 10.5 3 3" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Order or table"
                  className="w-full rounded-lg border border-zinc-800 bg-black py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#d7fe3b] focus:outline-none sm:w-56"
                />
              </label>
            </div>
          )}

          <div className={`${panel} mt-4 overflow-hidden`}>
            {orders.length === 0 ? (
              <Empty>No orders yet. They appear here as soon as a table places one.</Empty>
            ) : visible.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-zinc-400">No orders match these filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter("all");
                    setQuery("");
                  }}
                  className={`mt-3 cursor-pointer rounded text-sm font-medium text-[#d7fe3b] underline-offset-2 hover:underline ${focusRing}`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Recent orders for {r.name}</caption>
                    <thead>
                      <tr className="border-b border-zinc-900 bg-black/60 text-left">
                        <th scope="col" className={th}>Order</th>
                        <th scope="col" className={th}>Table</th>
                        <th scope="col" className={th}>Status</th>
                        <th scope="col" className={`${th} text-right`}>Items</th>
                        <th scope="col" className={`${th} text-right`}>Value</th>
                        <th scope="col" className={`${th} text-right`}>Placed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900">
                      {visible.map((o) => (
                        <tr key={o.id} className={rowHover}>
                          <th scope="row" className="px-5 py-3.5 text-left font-medium tabular-nums text-zinc-100">{orderNo(o)}</th>
                          <td className={td}>{o.tableId}</td>
                          <td className="px-5 py-3.5"><Badge text={o.status} /></td>
                          <td className={`${td} text-right tabular-nums`}>{o.itemCount}</td>
                          <td
                            className={`px-5 py-3.5 text-right font-medium tabular-nums ${
                              o.status === "cancelled" ? "text-zinc-500 line-through" : "text-zinc-100"
                            }`}
                          >
                            {formatInr(o.totalPaise)}
                          </td>
                          <td className={`${td} whitespace-nowrap text-right`}>
                            <time dateTime={o.createdAt}>{fmtDate(o.createdAt)}</time>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="divide-y divide-zinc-900 md:hidden">
                  {visible.map((o) => (
                    <li key={o.id} className="flex flex-col gap-2 px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium tabular-nums text-zinc-100">
                          {orderNo(o)}{" "}
                          <span className="font-normal text-zinc-400">· Table {o.tableId}</span>
                        </p>
                        <Badge text={o.status} />
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <p className="text-zinc-500">
                          {o.itemCount} {o.itemCount === 1 ? "item" : "items"} ·{" "}
                          <time dateTime={o.createdAt}>{fmtDate(o.createdAt)}</time>
                        </p>
                        <p
                          className={`font-medium tabular-nums ${
                            o.status === "cancelled" ? "text-zinc-500 line-through" : "text-zinc-100"
                          }`}
                        >
                          {formatInr(o.totalPaise)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Section>

        {/* ---------- Devices ---------- */}
        <Section
          id="devices"
          title="Devices"
          note={devices.length > 0 ? `${onlineCount} of ${devices.length} online` : undefined}
        >
          <div className={`${panel} mt-4 overflow-hidden`}>
            {devices.length === 0 ? (
              <Empty>No devices paired yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-sm">
                  <caption className="sr-only">Devices paired to {r.name}</caption>
                  <thead>
                    <tr className="border-b border-zinc-900 bg-black/60 text-left">
                      <th scope="col" className={th}>Device</th>
                      <th scope="col" className={th}>Table</th>
                      <th scope="col" className={th}>Status</th>
                      <th scope="col" className={th}>Battery</th>
                      <th scope="col" className={`${th} text-right`}>Last seen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {devices.map((d) => (
                      <tr key={d.id} className={rowHover}>
                        <th scope="row" className="px-5 py-3.5 text-left font-mono font-medium text-zinc-100">{d.deviceUid}</th>
                        <td className={td}>{d.tableId ?? "Not assigned"}</td>
                        <td className="px-5 py-3.5"><Badge text={d.online ? "online" : "offline"} /></td>
                        <td className={td}><Battery percent={d.batteryPercent} /></td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          {d.lastSeenAt ? <time dateTime={d.lastSeenAt}>{fmtDate(d.lastSeenAt)}</time> : "Never"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Section>

        {/* ---------- Loyalty ---------- */}
        <Section id="loyalty" title="Loyalty">
          <dl className={`${panel} mt-4 grid grid-cols-2 divide-zinc-900 sm:grid-cols-4 sm:divide-x`}>
            {[
              ["Members", loyalty.stats.members],
              ["Points outstanding", loyalty.stats.outstanding],
              ["Points issued", loyalty.stats.issued],
              ["Points redeemed", loyalty.stats.redeemed],
            ].map(([k, v], i) => (
              <div
                key={k as string}
                className={`px-5 py-4 ${i > 1 ? "border-t border-zinc-900 sm:border-t-0" : ""} ${
                  i % 2 === 1 ? "border-l border-zinc-900 sm:border-l-0" : ""
                }`}
              >
                <dt className={`${micro} text-zinc-400`}>{k}</dt>
                <dd className={`mt-1 text-xl font-bold tabular-nums ${i === 1 ? "text-[#d7fe3b]" : "text-zinc-50"}`}>
                  {num(v as number)}
                </dd>
              </div>
            ))}
          </dl>

          <div className={`${panel} mt-4 overflow-hidden`}>
            {loyalty.members.length === 0 ? (
              <Empty>No loyalty members yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] text-sm">
                  <caption className="sr-only">Loyalty members of {r.name}</caption>
                  <thead>
                    <tr className="border-b border-zinc-900 bg-black/60 text-left">
                      <th scope="col" className={th}>Customer phone</th>
                      <th scope="col" className={`${th} text-right`}>Points</th>
                      <th scope="col" className={th}>Status</th>
                      <th scope="col" className={`${th} text-right`}>Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {loyalty.members.map((m) => (
                      <tr key={m.id} className={rowHover}>
                        <th scope="row" className="px-5 py-3.5 text-left font-mono font-medium text-zinc-100">{m.phone}</th>
                        <td className={`${td} text-right tabular-nums`}>{num(m.balance)}</td>
                        <td className="px-5 py-3.5"><Badge text={m.status} /></td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          <time dateTime={m.createdAt}>{fmtDate(m.createdAt)}</time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Section>

        {/* ---------- Accounts ---------- */}
        <Section id="accounts" title="Login accounts">
          <div className={`${panel} mt-4 overflow-hidden`}>
            {accounts.length === 0 ? (
              <Empty>No login accounts for this restaurant.</Empty>
            ) : (
              <ul className="divide-y divide-zinc-900">
                {accounts.map((a, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="font-medium text-zinc-100">{cap(a.role)}</span>
                      <span className="text-zinc-400">
                        {a.username ?? "Signs in with email"}
                      </span>
                    </div>
                    <Badge text={a.active ? "active" : "disabled"} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}