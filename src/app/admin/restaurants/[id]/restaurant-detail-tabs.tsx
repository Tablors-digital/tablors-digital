"use client";

import { useMemo, useState } from "react";
import type { getRestaurantDetail } from "@/server/modules/admin/overview";
import type { getRestaurantCatalog } from "@/server/modules/admin/activity";
import type { TabKey } from "./restaurant-detail-utils";

type Detail = NonNullable<Awaited<ReturnType<typeof getRestaurantDetail>>>;
type Catalog = Awaited<ReturnType<typeof getRestaurantCatalog>>;

/* ---------- helpers ---------- */

const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);

const istFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const fmtDate = (d: Date | string) => istFormat.format(new Date(d));

const panel = "rounded-2xl border border-zinc-800/90 bg-zinc-950/80";
const card =
  "rounded-2xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/90 to-zinc-950 p-4 transition hover:border-[#c8ff00]/30";
const th = "px-4 py-3 text-xs font-medium uppercase tracking-wider text-zinc-400";
const td = "px-4 py-3 text-zinc-300";
const input =
  "w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-[#c8ff00]/50 focus:ring-2 focus:ring-[#c8ff00]/15";

const STATUS_BADGE: Record<string, string> = {
  new: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  preparing: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  ready: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  served: "border-[#c8ff00]/30 bg-[#c8ff00]/10 text-[#c8ff00]",
  billed: "border-zinc-700 bg-zinc-900 text-zinc-200",
  paid: "border-[#c8ff00]/30 bg-[#c8ff00]/10 text-[#c8ff00]",
  cancelled: "border-red-500/30 bg-red-500/10 text-red-300",
};
const STATUS_BAR: Record<string, string> = {
  new: "bg-sky-400",
  preparing: "bg-amber-400",
  ready: "bg-sky-400",
  served: "bg-[#c8ff00]",
  billed: "bg-zinc-400",
  paid: "bg-[#c8ff00]",
  cancelled: "bg-red-400",
};
const statusCls = (s: string) => STATUS_BADGE[s.toLowerCase()] ?? "border-zinc-700 bg-zinc-900 text-zinc-200";
const statusBar = (s: string) => STATUS_BAR[s.toLowerCase()] ?? "bg-zinc-500";

/* ---------- small components ---------- */

function Dt({ value }: { value: Date | string }) {
  // suppressHydrationWarning: Node and browser ICU can format dates slightly differently
  return <span suppressHydrationWarning>{fmtDate(value)}</span>;
}

function Kpi({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className={card}>
      <div className="text-xs font-medium text-zinc-400">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${accent ? "text-[#c8ff00]" : "text-white"}`}>
        {value}
      </div>
      {sub && <div className="mt-1 text-[11px] text-zinc-500">{sub}</div>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 border-b border-zinc-800/60 py-2.5 text-sm last:border-0">
      <span className="shrink-0 text-zinc-500">{label}</span>
      <span className="text-right text-zinc-200">
        {children === null || children === undefined || children === "" ? "—" : children}
      </span>
    </div>
  );
}

function SectionHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-5 py-4">
      <div>
        <h3 className="text-sm font-medium text-white">{title}</h3>
        {sub && <p className="text-xs text-zinc-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked */
        }
      }}
      className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:border-[#c8ff00]/40 hover:text-[#c8ff00]"
    >
      {done ? "Copied ✓" : "Copy"}
    </button>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="px-5 py-10 text-center text-sm text-zinc-500">{text}</div>;
}

function OrdersTable({ orders }: { orders: Detail["orders"] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-800/80 bg-zinc-900/50 text-left">
          <tr>
            <th className={th}>Order</th>
            <th className={th}>Table</th>
            <th className={th}>Status</th>
            <th className={th}>Items</th>
            <th className={th}>Value</th>
            <th className={th}>Placed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/60">
          {orders.length === 0 && (
            <tr>
              <td colSpan={6} className="px-5 py-8 text-center text-sm text-zinc-500">
                No orders found.
              </td>
            </tr>
          )}
          {orders.map((o) => (
            <tr key={o.id} className="transition hover:bg-zinc-900/40">
              <td className="px-4 py-3 font-medium text-white">{o.orderNo ? `#${o.orderNo}` : o.id.slice(-6)}</td>
              <td className={td}>{o.tableId || "—"}</td>
              <td className={td}>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs capitalize ${statusCls(o.status)}`}>
                  {o.status}
                </span>
              </td>
              <td className={`${td} tabular-nums`}>{o.itemCount}</td>
              <td className="px-4 py-3 font-medium tabular-nums text-[#c8ff00]">{inr(o.totalPaise)}</td>
              <td className={td}>
                <Dt value={o.createdAt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* Orders tab: search + status filter + show more */
function OrdersPanel({ orders }: { orders: Detail["orders"] }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [limit, setLimit] = useState(20);

  const statuses = useMemo(() => Array.from(new Set(orders.map((o) => o.status.toLowerCase()))), [orders]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (status !== "all" && o.status.toLowerCase() !== status) return false;
      if (!needle) return true;
      const no = o.orderNo ? `#${o.orderNo}` : o.id.slice(-6);
      return no.toLowerCase().includes(needle) || String(o.tableId ?? "").toLowerCase().includes(needle);
    });
  }, [orders, q, status]);

  const shown = filtered.slice(0, limit);
  const filteredTotal = filtered.reduce((s, o) => s + o.totalPaise, 0);

  return (
    <section className={`${panel} overflow-hidden`}>
      <SectionHead
        title="Recent Orders"
        sub={`${filtered.length} of ${orders.length} orders · ${inr(filteredTotal)} total`}
      />
      <div className="space-y-3 border-b border-zinc-800/60 px-5 py-4">
        <input
          className={input}
          placeholder="Search by order number or table…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(20);
          }}
        />
        <div className="flex flex-wrap gap-2">
          {["all", ...statuses].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setStatus(s);
                setLimit(20);
              }}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                status === s
                  ? "border-[#c8ff00]/40 bg-[#182208] text-[#c8ff00]"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <OrdersTable orders={shown} />
      {filtered.length > shown.length && (
        <div className="border-t border-zinc-800/60 p-4 text-center">
          <button
            type="button"
            onClick={() => setLimit((l) => l + 20)}
            className="cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-[#c8ff00]/40 hover:text-[#c8ff00]"
          >
            Show more ({filtered.length - shown.length} left)
          </button>
        </div>
      )}
    </section>
  );
}

/* Menu catalog with search + availability filter */
function MenuPanel({ catalog }: { catalog: Catalog }) {
  const [q, setQ] = useState("");
  const [onlyAvail, setOnlyAvail] = useState(false);

  const categories = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return catalog.categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter((it) => {
          if (onlyAvail && it.available === false) return false;
          if (!needle) return true;
          return it.name.toLowerCase().includes(needle) || String(it.code ?? "").toLowerCase().includes(needle);
        }),
      }))
      .filter((cat) => cat.items.length > 0 || (!needle && !onlyAvail));
  }, [catalog.categories, q, onlyAvail]);

  return (
    <section className={`${panel} overflow-hidden`}>
      <SectionHead title={`Menu Catalog (${catalog.totalItems} items)`} sub="Categories, pricing, and availability" />
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800/60 px-5 py-4">
        <input className={`${input} flex-1`} placeholder="Search menu items…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button
          type="button"
          onClick={() => setOnlyAvail((v) => !v)}
          className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition ${
            onlyAvail
              ? "border-[#c8ff00]/40 bg-[#182208] text-[#c8ff00]"
              : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          }`}
        >
          Available only
        </button>
      </div>
      <div className="max-h-[560px] divide-y divide-zinc-800/60 overflow-y-auto px-5 py-4">
        {categories.length === 0 && <div className="py-4 text-center text-sm text-zinc-500">No menu items found.</div>}
        {categories.map((cat) => (
          <div key={cat.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#c8ff00]">
              <span>{cat.name}</span>
              <span className="tabular-nums text-zinc-500">{cat.items.length}</span>
            </div>
            {cat.items.length === 0 ? (
              <p className="mt-1.5 text-xs text-zinc-500">No items in this category.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {cat.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/70 bg-zinc-900/50 px-3 py-2 text-xs transition hover:border-zinc-700"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-zinc-200">{item.name}</span>
                      {item.code && <span className="ml-2 font-mono text-[11px] text-zinc-500">{item.code}</span>}
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {item.available !== null && (
                        <span className={item.available ? "text-[#c8ff00]" : "text-zinc-500"}>
                          {item.available ? "Available" : "Unavailable"}
                        </span>
                      )}
                      <span className="font-medium tabular-nums text-white">
                        {item.pricePaise != null ? inr(item.pricePaise) : "—"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- main ---------- */

export default function RestaurantDetailTabs({
  detail,
  catalog,
  planName,
  activeTab,
}: {
  detail: Detail;
  catalog: Catalog;
  planName: string;
  activeTab: TabKey;
}) {
  const { restaurant: r, sales, orders, devices, loyalty, accounts } = detail;

  // Tab is client state: every tab's data is already loaded, so switching needs no server trip.
  const [tab, setTab] = useState<TabKey>(activeTab);

  const devicesOnline = devices.filter((d) => d.online).length;

  const goTab = (t: TabKey) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  // derived stats
  const avgBill = sales.paidBills > 0 ? Math.round(sales.totalPaise / sales.paidBills) : 0;
  const avg7 = Math.round(sales.last7DaysPaise / 7);
  const maxSales = Math.max(sales.todayPaise, sales.last7DaysPaise, sales.totalPaise, 1);
  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    orders.forEach((o) => m.set(o.status.toLowerCase(), (m.get(o.status.toLowerCase()) ?? 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [orders]);
  const redeemRate =
    loyalty.stats.issued > 0 ? Math.round((loyalty.stats.redeemed / loyalty.stats.issued) * 100) : 0;

  const navItems: { id: TabKey; label: string; subtitle: string; badge?: number; icon: React.ReactNode }[] = [
    {
      id: "overview",
      label: "Overview",
      subtitle: "Sales & key details",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      id: "orders",
      label: "Orders",
      subtitle: "Recent order history",
      badge: orders.length,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: "catalog",
      label: "Tables & Menu",
      subtitle: "Dining tables and items",
      badge: catalog.totalItems,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 7h16M4 12h16M4 17h10" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "devices",
      label: "Devices",
      subtitle: "Paired table devices",
      badge: devices.length,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="6" y="3" width="12" height="18" rx="2" />
          <path d="M11 18h2" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "loyalty",
      label: "Loyalty",
      subtitle: "Members & points",
      badge: loyalty.stats.members,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: "accounts",
      label: "Login Accounts",
      subtitle: "Owner & kitchen logins",
      badge: accounts.length,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 4-6 8-6s8 2 8 6" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];

  return (
    <div className="min-h-screen bg-[#070806] text-zinc-100 lg:flex">
      {/* Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-zinc-800/80 bg-[#0a0b08] p-4 lg:sticky lg:top-0 lg:block lg:h-screen">
        <div className="space-y-6">
        
          <a
            href="/admin"
            className="inline-flex items-center gap-1.5 px-2 pt-1 text-xs font-medium text-zinc-400 transition hover:text-[#c8ff00]"
          >
            <span>←</span>
            <span>Back to Super Admin</span>
          </a>

          <div className="px-2">
            <div className="truncate text-sm font-semibold tracking-tight text-white">{r.name}</div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">{r.id}</div>
          </div>

          <nav className="space-y-1.5" aria-label="Restaurant sections">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Restaurant
            </div>
            {navItems.map((item) => {
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTab(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left transition-all ${
                    isActive
                      ? "border border-[#c8ff00]/30 bg-[#182208] text-[#c8ff00] shadow-[0_0_24px_rgba(200,255,0,0.12)]"
                      : "border border-transparent text-zinc-400 hover:bg-zinc-900/80 hover:text-zinc-100"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                        isActive ? "bg-[#c8ff00]/15 text-[#c8ff00]" : "bg-zinc-900 text-zinc-400 group-hover:text-zinc-200"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <div>
                      <div className={`text-sm font-medium leading-tight ${isActive ? "text-[#c8ff00]" : ""}`}>
                        {item.label}
                      </div>
                      <div className="text-[11px] text-zinc-500">{item.subtitle}</div>
                    </div>
                  </div>
                  {typeof item.badge === "number" && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        isActive ? "bg-[#c8ff00] text-black" : "bg-zinc-800/90 text-zinc-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#070806]/85 px-4 py-3.5 backdrop-blur-md sm:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
         
              <a
                href="/admin"
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:text-[#c8ff00] lg:hidden"
              >
                ← Back
              </a>
              <h1 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">{r.name}</h1>
              <span className="rounded-full border border-[#c8ff00]/35 bg-[#c8ff00]/10 px-2.5 py-0.5 text-xs font-medium text-[#c8ff00]">
                {planName}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  r.active
                    ? "bg-[#c8ff00]/15 text-[#c8ff00] ring-1 ring-[#c8ff00]/35"
                    : "bg-zinc-800 text-zinc-300 ring-1 ring-zinc-700"
                }`}
              >
                {r.active ? "Active" : "Inactive"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-400 sm:inline">
                {activeNav.label}
              </span>
            </div>
          </div>

          {/* Mobile tabs */}
          <nav className="mx-auto mt-3 flex max-w-7xl gap-2 overflow-x-auto pb-1 lg:hidden" aria-label="Restaurant sections">
            {navItems.map((item) => {
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTab(item.id)}
                  className={`shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "border-[#c8ff00]/40 bg-[#182208] text-[#c8ff00]"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {item.label}
                  {typeof item.badge === "number" && <span className="ml-1.5 tabular-nums opacity-70">{item.badge}</span>}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
          <h2 className="sr-only">{activeNav.label}</h2>

          {/* ================= OVERVIEW ================= */}
          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Kpi label="Sales today" value={inr(sales.todayPaise)} sub="IST today" accent />
                <Kpi label="Sales (7 days)" value={inr(sales.last7DaysPaise)} sub={`≈ ${inr(avg7)} / day`} />
                <Kpi label="Sales (all time)" value={inr(sales.totalPaise)} sub={`${sales.paidBills} paid bills`} accent />
                <Kpi label="Avg. bill value" value={inr(avgBill)} sub="All time, paid bills" />
              </div>

              {catalog.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  {catalog.warnings.join(" ")}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-3">
                {/* Sales comparison */}
                <section className={`${panel} p-5 lg:col-span-2`}>
                  <h3 className="mb-4 text-sm font-medium text-white">Sales comparison</h3>
                  <div className="space-y-4">
                    {[
                      { label: "Today", value: sales.todayPaise },
                      { label: "Last 7 days", value: sales.last7DaysPaise },
                      { label: "All time", value: sales.totalPaise },
                    ].map((b) => (
                      <div key={b.label}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="text-zinc-400">{b.label}</span>
                          <span className="font-medium tabular-nums text-white">{inr(b.value)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-zinc-900">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#7fa300] to-[#c8ff00]"
                            style={{ width: `${Math.max((b.value / maxSales) * 100, b.value > 0 ? 2 : 0)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <h3 className="mb-3 mt-7 text-sm font-medium text-white">Orders by status</h3>
                  {statusCounts.length === 0 ? (
                    <p className="text-xs text-zinc-500">No orders yet.</p>
                  ) : (
                    <>
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-zinc-900">
                        {statusCounts.map(([s, n]) => (
                          <div
                            key={s}
                            className={statusBar(s)}
                            style={{ width: `${(n / orders.length) * 100}%` }}
                            title={`${s}: ${n}`}
                          />
                        ))}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                        {statusCounts.map(([s, n]) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => goTab("orders")}
                            className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400 transition hover:text-white"
                          >
                            <span className={`h-2 w-2 rounded-full ${statusBar(s)}`} />
                            <span className="capitalize">{s}</span>
                            <span className="tabular-nums text-zinc-500">{n}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </section>

                {/* At a glance — clickable */}
                <section className={`${panel} p-5`}>
                  <h3 className="mb-3 text-sm font-medium text-white">At a glance</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: "Orders", value: orders.length, to: "orders" as TabKey },
                      { label: "Tables", value: catalog.tables.length, to: "catalog" as TabKey },
                      { label: "Menu items", value: catalog.totalItems, to: "catalog" as TabKey },
                      { label: "Devices online", value: `${devicesOnline}/${devices.length}`, to: "devices" as TabKey },
                      { label: "Loyalty members", value: loyalty.stats.members, to: "loyalty" as TabKey },
                      { label: "Login accounts", value: accounts.length, to: "accounts" as TabKey },
                    ].map((x) => (
                      <button
                        key={x.label}
                        type="button"
                        onClick={() => goTab(x.to)}
                        className="group cursor-pointer rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-left transition hover:border-[#c8ff00]/40 hover:bg-[#182208]/60"
                      >
                        <div className="text-lg font-semibold tabular-nums text-white group-hover:text-[#c8ff00]">
                          {x.value}
                        </div>
                        <div className="text-[11px] text-zinc-500">{x.label}</div>
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 text-xs">
                    <span className="text-zinc-500">Points outstanding</span>
                    <span className="font-semibold tabular-nums text-[#c8ff00]">
                      {loyalty.stats.outstanding.toLocaleString("en-IN")}
                    </span>
                  </div>
                </section>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <section className={`${panel} p-5 lg:col-span-2`}>
                  <h3 className="mb-2 text-sm font-medium text-white">Restaurant details</h3>
                  <Row label="Restaurant ID">
                    <span className="font-mono text-xs">{r.id}</span>
                  </Row>
                  <Row label="Code">{r.code}</Row>
                  <Row label="Plan">{planName}</Row>
                  <Row label="Owner">{r.ownerName}</Row>
                  <Row label="City">{r.city}</Row>
                  <Row label="Email">
                    {r.email ? (
                      <a href={`mailto:${r.email}`} className="text-[#c8ff00] hover:underline">
                        {r.email}
                      </a>
                    ) : null}
                  </Row>
                  <Row label="Phone">
                    {r.phone ? (
                      <a href={`tel:${r.phone}`} className="text-[#c8ff00] hover:underline">
                        {r.phone}
                      </a>
                    ) : null}
                  </Row>
                  <Row label="Address">{r.address}</Row>
                </section>

                <section className={`${panel} p-5`}>
                  <h3 className="mb-2 text-sm font-medium text-white">Loyalty snapshot</h3>
                  <Row label="Issued">{loyalty.stats.issued.toLocaleString("en-IN")}</Row>
                  <Row label="Redeemed">{loyalty.stats.redeemed.toLocaleString("en-IN")}</Row>
                  <Row label="Redemption rate">{redeemRate}%</Row>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-900">
                    <div className="h-full rounded-full bg-[#c8ff00]" style={{ width: `${redeemRate}%` }} />
                  </div>
                </section>
              </div>

              <section className={`${panel} overflow-hidden`}>
                <SectionHead
                  title="Latest orders"
                  sub="Most recent 5"
                  right={
                    <button
                      type="button"
                      onClick={() => goTab("orders")}
                      className="cursor-pointer rounded-lg border border-[#c8ff00]/30 bg-[#182208] px-3 py-1.5 text-xs font-medium text-[#c8ff00] transition hover:bg-[#223009]"
                    >
                      View all orders →
                    </button>
                  }
                />
                <OrdersTable orders={orders.slice(0, 5)} />
              </section>
            </div>
          )}

          {/* ================= ORDERS ================= */}
          {tab === "orders" && <OrdersPanel orders={orders} />}

          {/* ================= TABLES & MENU ================= */}
          {tab === "catalog" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <section className={`${panel} h-fit overflow-hidden`}>
                <SectionHead title={`Tables (${catalog.tables.length})`} sub="Configured dining tables and capacity" />
                {catalog.tables.length === 0 ? (
                  <Empty text="No tables configured." />
                ) : (
                  <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
                    {catalog.tables.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 transition hover:border-[#c8ff00]/40"
                      >
                        <div className="text-sm font-semibold text-white">{t.label}</div>
                        <div className="mt-1 text-[11px] text-zinc-500">
                          {t.capacity != null ? `${t.capacity} seats` : "— seats"}
                        </div>
                        {t.status && (
                          <span className="mt-2 inline-block rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] capitalize text-zinc-300">
                            {t.status}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <MenuPanel catalog={catalog} />
            </div>
          )}

          {/* ================= DEVICES ================= */}
          {tab === "devices" && (
            <section className={`${panel} overflow-hidden`}>
              <SectionHead
                title={`Devices (${devices.length})`}
                sub={`Paired table devices, online status, and battery · ${devicesOnline} online`}
              />
              {devices.length === 0 ? (
                <Empty text="No devices paired." />
              ) : (
                <div className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
                  {devices.map((d) => {
                    const pct = d.batteryPercent ?? null;
                    return (
                      <div key={d.id} className={card}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-mono text-xs font-medium text-white">{d.deviceUid}</div>
                            <div className="mt-0.5 text-[11px] text-zinc-500">Table: {d.tableId ?? "—"}</div>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              d.online ? "bg-[#c8ff00]/15 text-[#c8ff00]" : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${d.online ? "bg-[#c8ff00]" : "bg-zinc-500"}`} />
                            {d.online ? "online" : "offline"}
                          </span>
                        </div>
                        <div className="mt-4">
                          <div className="mb-1 flex justify-between text-[11px] text-zinc-500">
                            <span>Battery</span>
                            <span className="tabular-nums text-zinc-300">{pct != null ? `${pct}%` : "—"}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-900">
                            <div
                              className={`h-full rounded-full ${
                                pct == null ? "" : pct < 20 ? "bg-red-400" : pct < 50 ? "bg-amber-400" : "bg-[#c8ff00]"
                              }`}
                              style={{ width: `${pct ?? 0}%` }}
                            />
                          </div>
                        </div>
                        <div className="mt-3 text-[11px] text-zinc-500">
                          Last seen: {d.lastSeenAt ? <Dt value={d.lastSeenAt} /> : "never"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ================= LOYALTY ================= */}
          {tab === "loyalty" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Kpi label="Enrolled members" value={loyalty.stats.members.toLocaleString("en-IN")} />
                <Kpi label="Points outstanding" value={loyalty.stats.outstanding.toLocaleString("en-IN")} accent />
                <Kpi
                  label="Issued / redeemed"
                  value={`${loyalty.stats.issued.toLocaleString("en-IN")} / ${loyalty.stats.redeemed.toLocaleString("en-IN")}`}
                />
                <Kpi label="Redemption rate" value={`${redeemRate}%`} accent />
              </div>
              <section className={`${panel} overflow-hidden`}>
                <SectionHead title="Members" sub={`${loyalty.members.length} enrolled customers`} />
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-zinc-800/80 bg-zinc-900/50 text-left">
                      <tr>
                        <th className={th}>Customer phone</th>
                        <th className={th}>Points</th>
                        <th className={th}>Status</th>
                        <th className={th}>Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {loyalty.members.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-5 py-8 text-center text-sm text-zinc-500">
                            No loyalty members yet.
                          </td>
                        </tr>
                      )}
                      {loyalty.members.map((m) => (
                        <tr key={m.id} className="transition hover:bg-zinc-900/40">
                          <td className="px-4 py-3 font-mono text-xs text-white">{m.phone}</td>
                          <td className="px-4 py-3 font-medium tabular-nums text-[#c8ff00]">
                            {m.balance.toLocaleString("en-IN")}
                          </td>
                          <td className={`${td} capitalize`}>{m.status}</td>
                          <td className={td}>
                            <Dt value={m.createdAt} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* ================= ACCOUNTS ================= */}
          {tab === "accounts" && (
            <section className={`${panel} overflow-hidden`}>
              <SectionHead title="Login Accounts" sub="Owner and kitchen portal accounts for this tenant" />
              {accounts.length === 0 ? (
                <Empty text="No owner or kitchen accounts found." />
              ) : (
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  {accounts.map((a, i) => (
                    <div key={i} className={`${card} flex items-center justify-between gap-3`}>
                      <div className="min-w-0">
                        <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] uppercase text-[#c8ff00]">
                          {a.role}
                        </span>
                        <div className="mt-2 truncate font-mono text-sm text-zinc-200">
                          {a.username ?? "(email sign-in)"}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            a.active ? "bg-[#c8ff00]/15 text-[#c8ff00]" : "bg-zinc-800 text-zinc-400"
                          }`}
                        >
                          {a.active ? "active" : "disabled"}
                        </span>
                        {a.username && <CopyButton text={a.username} />}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}