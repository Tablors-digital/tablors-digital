"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  moveRestaurantToBinAction,
  permanentlyDeleteRestaurantAction,
  restoreRestaurantAction,
  setRestaurantActiveAction,
  setRestaurantPlanAction,
} from "@/server/modules/admin/actions";
import { deleteLeadAction } from "@/server/modules/admin/lead-actions";
import type { PlatformActivity } from "@/server/modules/admin/activity";
import type { PlatformKpis, RestaurantSummary } from "@/server/modules/admin/overview";
import { PLANS, planLabel } from "@/server/modules/admin/plans";
import {
  DEFAULT_ADMIN_SETTINGS,
  type AdminSettingsData,
} from "@/server/modules/admin/settings-constants";
import { OnboardForm, type OnboardPrefill } from "./onboard-form";
import { AdminSettingsForm } from "./settings/admin-settings-form";

type Lead = {
  id: string;
  restaurantName: string;
  ownerName: string;
  city: string;
  tableCount: number;
  restaurantType: string;
  email: string;
  phone: string;
};

type TabKey = "overview" | "onboard" | "restaurants" | "trash" | "settings";
type ActionResult = { ok: boolean; error?: string };
type Confirm = { title: string; body: string; confirmLabel: string; danger?: boolean; run: () => void };

function formatInrClient(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

const istFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const formatWhen = (d: Date | null) => (d ? istFormat.format(new Date(d)) : "—");
const pct = (n: number, d: number) => (d > 0 ? Math.min(100, Math.round((n / d) * 100)) : 0);

const PLAN_BADGE: Record<string, string> = {
  starter: "border-zinc-700 bg-zinc-900 text-zinc-200",
  growth: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  pro: "border-[#d7fe3b]/35 bg-[#d7fe3b]/10 text-[#d7fe3b]",
  enterprise: "border-[#d7fe3b]/50 bg-[#d7fe3b]/15 text-[#d7fe3b]",
};

const ORDER_BADGE: Record<string, string> = {
  paid: "bg-[#d7fe3b]/15 text-[#d7fe3b]",
  served: "bg-[#d7fe3b]/15 text-[#d7fe3b]",
  ready: "bg-sky-500/15 text-sky-300",
  preparing: "bg-amber-500/15 text-amber-300",
  cancelled: "bg-red-500/15 text-red-300",
};

const panel = "rounded-xl border border-zinc-800 bg-zinc-950";
const tile = "rounded-xl border border-zinc-800/80 bg-black/60";
const sectionTitle = "text-base font-semibold tracking-tight text-zinc-50";
const sectionSub = "mt-0.5 text-xs text-zinc-400";
const microLabel = "text-[11px] font-medium uppercase tracking-wider text-zinc-400";
const subtleBtn =
  "cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#d7fe3b]/50 hover:text-[#d7fe3b] disabled:cursor-not-allowed disabled:opacity-50";
const limeBtnSm =
  "cursor-pointer rounded-lg border border-[#d7fe3b]/40 bg-[#d7fe3b]/10 px-3.5 py-2 text-xs font-semibold text-[#d7fe3b] transition hover:bg-[#d7fe3b]/20 disabled:cursor-not-allowed disabled:opacity-50";
const limeBtnSolid =
  "cursor-pointer rounded-lg bg-[#d7fe3b] text-black shadow-[0_0_20px_rgba(215,254,59,0.22)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const dangerBtn =
  "cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50";
const selectCls =
  "cursor-pointer rounded-lg border border-zinc-800 bg-black px-3 py-2 text-sm text-zinc-100 focus:border-[#d7fe3b] focus:outline-none";
const theadCls =
  "border-b border-zinc-900 bg-black/60 text-left text-[11px] font-medium uppercase tracking-wider text-zinc-400";

function SignOutButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-zinc-400 transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{pending ? "Signing out…" : "Sign out"}</span>
    </button>
  );
}

function Meter({ value, tone = "lime" }: { value: number; tone?: "lime" | "zinc" }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
      <div
        className={`h-full rounded-full ${
          tone === "lime"
            ? "bg-[#d7fe3b] shadow-[0_0_10px_rgba(215,254,59,0.5)]"
            : "bg-zinc-500"
        }`}
        style={{ width: `${value}%` }}
      />
    </div>
  );
}

function KpiIcon({ d }: { d: string }) {
  return (
    <svg className="h-3.5 w-3.5 text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AdminTabs({
  kpis,
  activity,
  liveRestaurants,
  trashRestaurants,
  leads,
  canOnboard,
  signOutAction,
  initialSettings = DEFAULT_ADMIN_SETTINGS,
}: {
  kpis: PlatformKpis;
  activity: PlatformActivity;
  liveRestaurants: RestaurantSummary[];
  trashRestaurants: RestaurantSummary[];
  leads: Lead[];
  canOnboard: boolean;
  signOutAction: () => Promise<void>;
  initialSettings?: AdminSettingsData;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("overview");
  const [settings, setSettings] = useState<AdminSettingsData>(initialSettings);
  const [prevInitialSettings, setPrevInitialSettings] = useState(initialSettings);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [prefill, setPrefill] = useState<OnboardPrefill | null>(null);
  const [listVersion, setListVersion] = useState(0);
  const [prevRestaurants, setPrevRestaurants] = useState(liveRestaurants);
  const [planOverride, setPlanOverride] = useState<Record<string, { v: number; plan: string }>>({});
  const [isPending, startTransition] = useTransition();

  if (prevInitialSettings !== initialSettings) {
    setPrevInitialSettings(initialSettings);
    setSettings(initialSettings);
  }

  if (prevRestaurants !== liveRestaurants) {
    setPrevRestaurants(liveRestaurants);
    setListVersion((v) => v + 1);
  }

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 6000);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setConfirm(null);
      setMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileNavOpen || confirm ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileNavOpen, confirm]);

  const openRestaurantDetail = (id: string) => {
    setMobileNavOpen(false);
    startTransition(() => {
      router.push(`/admin/restaurants/${encodeURIComponent(id)}`);
    });
  };

  const planOf = (r: RestaurantSummary) => {
    const ov = planOverride[r.id];
    return ov && ov.v === listVersion ? ov.plan : r.plan;
  };
  const filtersActive = search.trim() !== "" || planFilter !== "all" || statusFilter !== "all";

  const filteredLive = liveRestaurants.filter((r) => {
    if (planFilter !== "all" && planOf(r) !== planFilter) return false;
    if (statusFilter === "active" && !r.active) return false;
    if (statusFilter === "inactive" && r.active) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      r.id.toLowerCase().includes(q) ||
      (r.code ?? "").toLowerCase().includes(q) ||
      (r.ownerName ?? "").toLowerCase().includes(q) ||
      (r.city ?? "").toLowerCase().includes(q) ||
      (r.ownerUsername ?? "").toLowerCase().includes(q) ||
      (r.kitchenUsername ?? "").toLowerCase().includes(q)
    );
  });

  function runAction(fn: () => Promise<ActionResult>, okMsg: string, onFail?: () => void) {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          setFeedback({ type: "ok", text: okMsg });
          router.refresh();
        } else {
          setFeedback({ type: "err", text: res.error ?? "Action failed." });
          onFail?.();
        }
      } catch {
        setFeedback({ type: "err", text: "Action failed. Please try again." });
        onFail?.();
      }
    });
  }

  function goTab(next: TabKey) {
    setMobileNavOpen(false);
    startTransition(() => {
      setTab(next);
    });
  }

  function clearFilters() {
    setSearch("");
    setPlanFilter("all");
    setStatusFilter("all");
  }

  function openRestaurants(opts: { plan?: string; status?: string } = {}) {
    setSearch("");
    setPlanFilter(opts.plan ?? "all");
    setStatusFilter(opts.status ?? "all");
    goTab("restaurants");
  }

  function onboardLead(lead: Lead) {
    setPrefill({
      id: lead.id,
      restaurantName: lead.restaurantName,
      ownerName: lead.ownerName,
      email: lead.email,
      phone: lead.phone,
      city: lead.city,
      tableCount: lead.tableCount,
    });
    goTab("onboard");
  }

  function startBlankOnboard() {
    setPrefill(null);
    goTab("onboard");
  }

  const inactiveCount = Math.max(0, kpis.restaurantsTotal - kpis.restaurantsActive);
  const offlineDevices = Math.max(0, kpis.devicesProvisioned - kpis.devicesOnline);
  const planTotal = PLANS.reduce((sum, p) => sum + (kpis.planMix[p.id] ?? 0), 0);

  const attention: string[] = [];
  if (offlineDevices > 0) attention.push(`${offlineDevices} device${offlineDevices === 1 ? "" : "s"} offline`);
  if (inactiveCount > 0) attention.push(`${inactiveCount} inactive tenant${inactiveCount === 1 ? "" : "s"}`);
  if (leads.length > 0) attention.push(`${leads.length} new demo request${leads.length === 1 ? "" : "s"}`);

  const navItems: { id: TabKey; label: string; badge?: number; icon: React.ReactNode }[] = [
    {
      id: "overview",
      label: "Overview",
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
      id: "onboard",
      label: "Onboard Tenant",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      id: "restaurants",
      label: "Restaurants",
      badge: liveRestaurants.length,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: "trash",
      label: "Trash / Bin",
      badge: trashRestaurants.length,
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: "settings",
      label: "Settings",
      icon: (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
  ];

  const activeNav = navItems.find((n) => n.id === tab) ?? navItems[0];
  const sidebarTitle =
    settings.displayName && settings.displayName !== DEFAULT_ADMIN_SETTINGS.displayName
      ? settings.displayName
      : "Tablors";

  const SidebarContent = (
    <div className="relative flex h-full flex-col justify-between">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-40 w-40 -translate-x-1/2 rounded-full bg-[#d7fe3b] opacity-[0.08] blur-[80px]"
      />

      <div className="relative space-y-6">
        <div className="flex items-center justify-between border-b border-zinc-900 pb-5">
          <div className="flex min-w-0 items-center space-x-3">
            {settings.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.logoDataUrl}
                alt="Admin logo"
                className="h-9 w-12 shrink-0 rounded-lg border border-zinc-800 bg-black object-contain p-1 shadow-[0_0_16px_rgba(215,254,59,0.2)]"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#d7fe3b] font-serif text-lg font-bold text-black shadow-[0_0_16px_rgba(215,254,59,0.3)]">
                T
              </div>
            )}
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="truncate font-serif text-xl font-bold tracking-wider text-zinc-50"
                style={{ textShadow: "0 0 18px rgba(215,254,59,0.3)" }}
              >
                {sidebarTitle}
              </span>
              <span className="shrink-0 rounded-full border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#d7fe3b]">
                Admin
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="cursor-pointer rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100 lg:hidden"
            aria-label="Close navigation"
          >
            ✕
          </button>
        </div>

        <nav className="space-y-1" aria-label="Workspace">
          {navItems.map((item) => {
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => goTab(item.id)}
                className={`group flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-all ${
                  isActive
                    ? "border-[#d7fe3b]/25 bg-[#d7fe3b]/10 text-[#d7fe3b] shadow-[0_0_24px_rgba(215,254,59,0.1)]"
                    : "border-transparent text-zinc-400 hover:bg-zinc-900/70 hover:text-zinc-100"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={isActive ? "text-[#d7fe3b]" : "text-zinc-400 group-hover:text-zinc-200"}>
                    {item.icon}
                  </span>
                  <span className="text-sm font-medium">{item.label}</span>
                </div>
                {isActive && typeof item.badge !== "number" && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#d7fe3b]"
                    style={{ boxShadow: "0 0 8px #d7fe3b" }}
                  />
                )}
                {typeof item.badge === "number" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                      isActive ? "bg-[#d7fe3b] text-black" : "bg-zinc-900 text-zinc-300"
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

      <div className="relative space-y-3 border-t border-zinc-900 pt-4">
        <form action={signOutAction}>
          <SignOutButton />
        </form>

        <div className="flex items-center space-x-2 px-3 text-xs text-zinc-500">
          <span
            className="h-2 w-2 animate-pulse rounded-full bg-[#d7fe3b]"
            style={{ boxShadow: "0 0 8px #d7fe3b" }}
          />
          <span>System Online</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-black text-zinc-100 lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-zinc-800 bg-zinc-950 p-4 lg:sticky lg:top-0 lg:block lg:h-screen md:p-6">
        {SidebarContent}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 cursor-pointer bg-black/80"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-4">
            {SidebarContent}
          </aside>
        </div>
      )}

      <div className="min-w-0 flex-1 bg-black">
        <header className="sticky top-0 z-30 border-b border-zinc-900 bg-black/90 px-4 py-3.5 backdrop-blur-md sm:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-zinc-300 transition hover:text-zinc-100 lg:hidden"
                aria-label="Open navigation"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                  Super Admin
                </p>
                <h1 className="font-serif text-xl font-bold tracking-tight text-zinc-50">
                  {activeNav.label === "Settings" ? "Admin Settings" : activeNav.label}
                </h1>
              </div>
            </div>

            {tab !== "onboard" && tab !== "settings" && (
              <button
                type="button"
                onClick={startBlankOnboard}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold ${limeBtnSolid}`}
              >
                <span>+</span>
                <span>New Restaurant</span>
              </button>
            )}
          </div>
        </header>

        {feedback && (
          <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4 sm:justify-end sm:px-8">
            <div
              role="status"
              className={`pointer-events-auto flex w-full max-w-md items-center justify-between rounded-xl border px-4 py-3 text-sm shadow-xl backdrop-blur ${
                feedback.type === "ok"
                  ? "border-[#d7fe3b]/35 bg-zinc-950/95 text-[#d7fe3b] shadow-[0_0_24px_rgba(215,254,59,0.12)]"
                  : "border-red-500/30 bg-zinc-950/95 text-red-200"
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="ml-4 cursor-pointer text-xs opacity-75 transition hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto max-w-7xl space-y-6 px-3 py-4 sm:p-8 lg:p-10">
          {tab === "overview" && (
            <div className="space-y-6">
              <section className={`${panel} grid grid-cols-1 gap-px overflow-hidden bg-zinc-900 sm:grid-cols-2 xl:grid-cols-4`}>
                <div className="bg-zinc-950 p-5">
                  <div className="flex items-center gap-2">
                    <KpiIcon d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
                    <span className={microLabel}>Restaurants</span>
                  </div>
                  <div className="mt-3 text-3xl font-bold tracking-tight text-[#d7fe3b] tabular-nums">
                    {kpis.restaurantsTotal}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    {kpis.restaurantsActive} active · {kpis.restaurantsTrashed} in bin
                  </div>
                  <div className="mt-3">
                    <Meter value={pct(kpis.restaurantsActive, kpis.restaurantsTotal)} />
                  </div>
                </div>

                <div className="bg-zinc-950 p-5">
                  <div className="flex items-center gap-2">
                    <KpiIcon d="M8 4h8M6 7h12v13H6zM9 11h6M9 15h4" />
                    <span className={microLabel}>Orders today</span>
                  </div>
                  <div className="mt-3 text-3xl font-bold tracking-tight text-zinc-50 tabular-nums">
                    {kpis.ordersToday}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    <span className="tabular-nums">{kpis.ordersTotal.toLocaleString("en-IN")}</span> all-time orders
                  </div>
                  <div className="mt-3 h-1.5" />
                </div>

                <div className="bg-zinc-950 p-5">
                  <div className="flex items-center gap-2">
                    <KpiIcon d="M7 4h10M7 8h10M7 4c4 0 5 2 5 4s-2 4-6 4l7 8" />
                    <span className={microLabel}>Gross paid sales</span>
                  </div>
                  <div className="mt-3 text-3xl font-bold tracking-tight text-[#d7fe3b] tabular-nums">
                    {formatInrClient(kpis.salesTodayPaise)}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    IST today · <span className="tabular-nums">{formatInrClient(kpis.salesTotalPaise)}</span> all-time
                  </div>
                  <div className="mt-3 h-1.5" />
                </div>

                <div className="bg-zinc-950 p-5">
                  <div className="flex items-center gap-2">
                    <KpiIcon d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2" />
                    <span className={microLabel}>Table devices</span>
                  </div>
                  <div className="mt-3 text-3xl font-bold tracking-tight text-zinc-50 tabular-nums">
                    {kpis.devicesOnline}/{kpis.devicesProvisioned}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    online · {kpis.devicesRequested} requested
                  </div>
                  <div className="mt-3">
                    <Meter value={pct(kpis.devicesOnline, kpis.devicesProvisioned)} />
                  </div>
                </div>
              </section>

              <div className={`${panel} flex flex-wrap items-center gap-3 px-5 py-4`}>
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    attention.length === 0
                      ? "bg-[#d7fe3b] shadow-[0_0_10px_rgba(215,254,59,0.85)]"
                      : "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]"
                  }`}
                />
                <p className="text-sm text-zinc-200">
                  {attention.length === 0 ? "Nothing needs your attention right now." : attention.join(" · ")}
                </p>
              </div>

              <div className="grid gap-5 lg:grid-cols-3">
                <div className={`${panel} p-5 lg:col-span-2`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className={sectionTitle}>Subscription Plan Distribution</h2>
                      <p className={sectionSub}>Click a tier to see its tenants</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openRestaurants()}
                      className="cursor-pointer text-xs font-medium text-[#d7fe3b] transition hover:opacity-80"
                    >
                      Manage plans →
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {PLANS.map((p) => {
                      const count = kpis.planMix[p.id] ?? 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openRestaurants({ plan: p.id })}
                          className={`${tile} cursor-pointer p-4 text-left transition hover:border-[#d7fe3b]/40`}
                        >
                          <div className="text-xs text-zinc-400">{p.label}</div>
                          <div className="mt-1 text-2xl font-bold text-zinc-50 tabular-nums">{count}</div>
                          <div className="mt-2">
                            <Meter value={pct(count, planTotal)} />
                          </div>
                          <div className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
                            {pct(count, planTotal)}% of tenants
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className={`${panel} p-5`}>
                  <h2 className={sectionTitle}>Platform Loyalty</h2>
                  <p className={sectionSub}>Across all live restaurants</p>
                  <div className="mt-4 space-y-3">
                    <div className={`flex items-center justify-between px-4 py-3 ${tile}`}>
                      <span className="text-xs text-zinc-400">Enrolled members</span>
                      <span className="text-base font-bold text-zinc-50 tabular-nums">
                        {kpis.loyaltyMembers.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <div className={`flex items-center justify-between px-4 py-3 ${tile}`}>
                      <span className="text-xs text-zinc-400">Points outstanding</span>
                      <span className="text-base font-bold text-[#d7fe3b] tabular-nums">
                        {kpis.loyaltyPointsOutstanding.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-3">
                <div className={`${panel} p-5`}>
                  <h2 className={sectionTitle}>Quick Actions</h2>
                  <p className={sectionSub}>Jump straight to common work</p>
                  <div className="mt-4 grid gap-2">
                    <button type="button" onClick={startBlankOnboard} className={`${limeBtnSm} text-left`}>
                      + Onboard a new restaurant
                    </button>
                    <button
                      type="button"
                      onClick={() => openRestaurants({ status: "inactive" })}
                      className={`${subtleBtn} flex items-center justify-between py-2.5 text-left`}
                    >
                      <span>Review inactive tenants</span>
                      <span className="tabular-nums text-zinc-400">{inactiveCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openRestaurants()}
                      className={`${subtleBtn} flex items-center justify-between py-2.5 text-left`}
                    >
                      <span>All restaurants</span>
                      <span className="tabular-nums text-zinc-400">{kpis.restaurantsTotal}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goTab("trash")}
                      className={`${subtleBtn} flex items-center justify-between py-2.5 text-left`}
                    >
                      <span>Open Trash / Bin</span>
                      <span className="tabular-nums text-zinc-400">{kpis.restaurantsTrashed}</span>
                    </button>
                  </div>
                </div>

                <div className={`${panel} p-5`}>
                  <h2 className={sectionTitle}>Tenant &amp; Fleet Health</h2>
                  <p className={sectionSub}>Active vs inactive, online vs offline</p>
                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Active tenants</span>
                        <span className="font-medium text-zinc-200 tabular-nums">
                          {kpis.restaurantsActive} / {kpis.restaurantsTotal}
                        </span>
                      </div>
                      <Meter value={pct(kpis.restaurantsActive, kpis.restaurantsTotal)} />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Devices online</span>
                        <span className="font-medium text-zinc-200 tabular-nums">
                          {kpis.devicesOnline} / {kpis.devicesProvisioned}
                        </span>
                      </div>
                      <Meter value={pct(kpis.devicesOnline, kpis.devicesProvisioned)} />
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-zinc-400">Provisioned vs requested</span>
                        <span className="font-medium text-zinc-200 tabular-nums">
                          {kpis.devicesProvisioned} / {kpis.devicesRequested}
                        </span>
                      </div>
                      <Meter value={pct(kpis.devicesProvisioned, kpis.devicesRequested)} tone="zinc" />
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-900 pt-3 text-xs text-zinc-500">
                      <span>Offline devices</span>
                      <span className={`font-medium tabular-nums ${offlineDevices > 0 ? "text-amber-300" : "text-zinc-300"}`}>
                        {offlineDevices}
                      </span>
                    </div>
                  </div>
                </div>

                <div className={`${panel} p-5`}>
                  <h2 className={sectionTitle}>Offline Devices</h2>
                  <p className={sectionSub}>Most recently seen first</p>
                  <ul className="mt-4 space-y-2">
                    {activity.offlineDevices.length === 0 && (
                      <li className={`px-4 py-3 text-xs text-zinc-500 ${tile}`}>
                        All provisioned devices are online.
                      </li>
                    )}
                    {activity.offlineDevices.map((d) => (
                      <li key={`${d.restaurantId}-${d.deviceUid}`}>
                        <Link
                          href={`/admin/restaurants/${encodeURIComponent(d.restaurantId)}`}
                          prefetch={false}
                          onClick={(e) => {
                            e.preventDefault();
                            openRestaurantDetail(d.restaurantId);
                          }}
                          className={`block cursor-pointer px-4 py-3 transition hover:border-[#d7fe3b]/40 ${tile}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="truncate font-medium text-zinc-200">{d.restaurantName}</span>
                            <span className="shrink-0 font-mono text-[11px] text-zinc-500">{d.deviceUid}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-zinc-500">
                            {d.tableId ? `Table ${d.tableId} · ` : ""}
                            {d.batteryPercent != null ? `${d.batteryPercent}% battery · ` : ""}
                            seen {formatWhen(d.lastSeenAt)}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <section className={`${panel} overflow-hidden`}>
                  <div className="border-b border-zinc-900 px-5 py-4">
                    <h2 className={sectionTitle}>Recent Orders</h2>
                    <p className={sectionSub}>Latest across all live restaurants</p>
                  </div>
                  <ul className="divide-y divide-zinc-900">
                    {activity.recentOrders.length === 0 && (
                      <li className="px-5 py-8 text-center text-sm text-zinc-500">No orders yet.</li>
                    )}
                    {activity.recentOrders.map((o) => (
                      <li key={o.id}>
                        <Link
                          href={`/admin/restaurants/${encodeURIComponent(o.restaurantId)}`}
                          prefetch={false}
                          onClick={(e) => {
                            e.preventDefault();
                            openRestaurantDetail(o.restaurantId);
                          }}
                          className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-zinc-900/60"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-zinc-100">
                              {o.restaurantName}
                              <span className="ml-2 font-mono text-[11px] text-zinc-500">
                                #{o.orderNo ?? o.id.slice(0, 6)}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {o.tableId ? `Table ${o.tableId} · ` : ""}
                              {o.itemCount} items · {formatWhen(o.createdAt)}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-sm font-semibold text-zinc-200 tabular-nums">
                              {formatInrClient(o.totalPaise)}
                            </div>
                            <span
                              className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                                ORDER_BADGE[o.status] ?? "bg-zinc-900 text-zinc-300"
                              }`}
                            >
                              {o.status}
                            </span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className={`${panel} overflow-hidden`}>
                  <div className="border-b border-zinc-900 px-5 py-4">
                    <h2 className={sectionTitle}>Recent Payments</h2>
                    <p className={sectionSub}>Latest paid bills across the platform</p>
                  </div>
                  <ul className="divide-y divide-zinc-900">
                    {activity.recentPayments.length === 0 && (
                      <li className="px-5 py-8 text-center text-sm text-zinc-500">No paid bills yet.</li>
                    )}
                    {activity.recentPayments.map((p, i) => (
                      <li key={`${p.restaurantId}-${p.paidAt.toString()}-${i}`}>
                        <Link
                          href={`/admin/restaurants/${encodeURIComponent(p.restaurantId)}`}
                          prefetch={false}
                          onClick={(e) => {
                            e.preventDefault();
                            openRestaurantDetail(p.restaurantId);
                          }}
                          className="flex cursor-pointer items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-zinc-900/60"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-zinc-100">{p.restaurantName}</div>
                            <div className="text-[11px] text-zinc-500">{formatWhen(p.paidAt)}</div>
                          </div>
                          <div className="shrink-0 text-base font-bold text-[#d7fe3b] tabular-nums">
                            {formatInrClient(p.totalPaise)}
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <section className={`${panel} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 px-5 py-4">
                  <div>
                    <h2 className={sectionTitle}>Inbound Demo Requests</h2>
                    <p className={sectionSub}>
                      Prospective restaurant leads submitted from the landing page ({leads.length})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canOnboard || leads.length === 0}
                    title={!canOnboard ? "Sign in with a real super-admin account to onboard" : undefined}
                    onClick={() => onboardLead(leads[0])}
                    className={limeBtnSm}
                  >
                    Onboard latest lead →
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className={theadCls}>
                      <tr>
                        <th className="px-5 py-3">Restaurant</th>
                        <th className="px-5 py-3">Owner</th>
                        <th className="px-5 py-3">City</th>
                        <th className="px-5 py-3">Tables</th>
                        <th className="px-5 py-3">Type</th>
                        <th className="px-5 py-3">Contact</th>
                        <th className="px-5 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900">
                      {leads.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-5 py-8 text-center text-sm text-zinc-500">
                            No demo requests submitted yet.
                          </td>
                        </tr>
                      )}
                      {leads.map((lead) => (
                        <tr key={lead.id} className="transition hover:bg-zinc-900/60">
                          <td className="px-5 py-3.5 font-medium text-zinc-100">{lead.restaurantName}</td>
                          <td className="px-5 py-3.5 text-zinc-300">{lead.ownerName}</td>
                          <td className="px-5 py-3.5 text-zinc-400">{lead.city || "—"}</td>
                          <td className="px-5 py-3.5 text-zinc-300 tabular-nums">{lead.tableCount}</td>
                          <td className="px-5 py-3.5">
                            <span className="rounded-md border border-zinc-800 bg-black/60 px-2 py-0.5 text-xs text-zinc-300">
                              {lead.restaurantType}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-zinc-400">
                            {[lead.email, lead.phone].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={!canOnboard}
                                title={!canOnboard ? "Sign in with a real super-admin account to onboard" : undefined}
                                onClick={() => onboardLead(lead)}
                                className={limeBtnSm}
                              >
                                Onboard →
                              </button>
                              <button
                                type="button"
                                disabled={!canOnboard || isPending}
                                onClick={() =>
                                  setConfirm({
                                    title: `Delete the demo request from ${lead.restaurantName}?`,
                                    body: "This permanently removes the request from the list. This cannot be undone.",
                                    confirmLabel: "Delete",
                                    danger: true,
                                    run: () =>
                                      runAction(
                                        () => deleteLeadAction(lead.id),
                                        `Deleted the demo request from ${lead.restaurantName}.`,
                                      ),
                                  })
                                }
                                className={dangerBtn}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === "onboard" && (
            <div>
              {canOnboard ? (
                <OnboardForm prefill={prefill} onPrefillConsumed={() => setPrefill(null)} />
              ) : (
                <div className={`p-5 text-sm text-zinc-400 ${panel}`}>
                  Sign in with a real super-admin account (email + password) to onboard restaurants.
                </div>
              )}
            </div>
          )}

          {tab === "restaurants" && (
            <div className="space-y-4">
              <div className={`flex flex-wrap items-center justify-between gap-3 p-4 ${panel}`}>
                <div className="flex flex-1 flex-wrap items-center gap-3">
                  <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search restaurant, owner, city, username..."
                      aria-label="Search restaurants"
                      className="w-full rounded-lg border border-zinc-800 bg-black py-2 pl-3.5 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#d7fe3b] focus:outline-none"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-md px-1.5 text-zinc-500 transition hover:text-zinc-100"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <select
                    value={planFilter}
                    onChange={(e) => setPlanFilter(e.target.value)}
                    aria-label="Filter by plan"
                    className={selectCls}
                  >
                    <option value="all">All plans</option>
                    {PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter by status"
                    className={selectCls}
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active only</option>
                    <option value="inactive">Inactive only</option>
                  </select>
                  {filtersActive && (
                    <button type="button" onClick={clearFilters} className={subtleBtn}>
                      Clear filters
                    </button>
                  )}
                </div>
                <div className="text-xs text-zinc-500">
                  Showing{" "}
                  <span className="font-medium text-zinc-200 tabular-nums">{filteredLive.length}</span> of{" "}
                  {liveRestaurants.length}
                </div>
              </div>

              <div className={`overflow-hidden ${panel}`}>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className={theadCls}>
                      <tr>
                        <th className="px-5 py-3.5">Restaurant &amp; Owner</th>
                        <th className="px-5 py-3.5">Login Accounts</th>
                        <th className="px-5 py-3.5">Plan &amp; Status</th>
                        <th className="px-5 py-3.5">Orders &amp; Sales</th>
                        <th className="px-5 py-3.5">Devices &amp; Loyalty</th>
                        <th className="px-5 py-3.5 text-right">Controls</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900">
                      {filteredLive.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-5 py-10 text-center text-sm text-zinc-500">
                            No restaurants match your current filters.
                            {filtersActive && (
                              <button
                                type="button"
                                onClick={clearFilters}
                                className="ml-2 cursor-pointer text-[#d7fe3b] transition hover:opacity-80"
                              >
                                Clear filters
                              </button>
                            )}
                          </td>
                        </tr>
                      )}
                      {filteredLive.map((r) => (
                        <tr key={r.id} className="align-top transition hover:bg-zinc-900/60">
                          <td className="px-5 py-4">
                            <Link
                              href={`/admin/restaurants/${encodeURIComponent(r.id)}`}
                              prefetch={false}
                              onClick={(e) => {
                                e.preventDefault();
                                openRestaurantDetail(r.id);
                              }}
                              className="cursor-pointer text-sm font-semibold text-zinc-100 underline-offset-4 transition hover:text-[#d7fe3b] hover:underline"
                            >
                              {r.name}
                            </Link>
                            <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                              {r.id}
                              {r.code ? ` · Code: ${r.code}` : ""}
                            </div>
                            <div className="mt-2 text-xs text-zinc-300">
                              {r.ownerName ?? "—"}
                              {r.city ? ` · ${r.city}` : ""}
                            </div>
                            <div className="mt-0.5 text-xs text-zinc-500">
                              {[r.email, r.phone].filter(Boolean).join(" · ")}
                            </div>
                            {r.address && <div className="mt-0.5 text-[11px] text-zinc-500">{r.address}</div>}
                          </td>

                          <td className="px-5 py-4">
                            <div className="space-y-1.5 font-mono text-xs">
                              <div className="rounded-lg border border-zinc-800/80 bg-black/60 px-2.5 py-1 text-zinc-300">
                                <span className="text-zinc-500">Owner:</span> {r.ownerUsername ?? "—"}
                              </div>
                              <div className="rounded-lg border border-zinc-800/80 bg-black/60 px-2.5 py-1 text-zinc-300">
                                <span className="text-zinc-500">Kitchen:</span> {r.kitchenUsername ?? "—"}
                                {r.kitchenActive === false && (
                                  <span className="ml-1.5 text-[10px] text-amber-300">(inactive)</span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="space-y-2.5 px-5 py-4">
                            <div>
                              <select
                                disabled={!canOnboard || isPending}
                                value={planOf(r)}
                                aria-label={`Plan for ${r.name}`}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setPlanOverride((m) => ({ ...m, [r.id]: { v: listVersion, plan: next } }));
                                  runAction(
                                    () => setRestaurantPlanAction(r.id, next),
                                    `Updated ${r.name} plan to ${planLabel(next)}.`,
                                    () =>
                                      setPlanOverride((m) => {
                                        const nextMap = { ...m };
                                        delete nextMap[r.id];
                                        return nextMap;
                                      }),
                                  );
                                }}
                                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 ${
                                  PLAN_BADGE[planOf(r)] ?? PLAN_BADGE.starter
                                }`}
                              >
                                {PLANS.map((p) => (
                                  <option key={p.id} value={p.id} className="bg-zinc-950 text-zinc-100">
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                                  r.active
                                    ? "bg-[#d7fe3b]/15 text-[#d7fe3b] ring-1 ring-[#d7fe3b]/35"
                                    : "bg-zinc-900 text-zinc-300 ring-1 ring-zinc-700"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    r.active ? "bg-[#d7fe3b] shadow-[0_0_8px_rgba(215,254,59,0.85)]" : "bg-zinc-500"
                                  }`}
                                />
                                {r.active ? "Active" : "Inactive"}
                              </span>
                            </div>
                          </td>

                          <td className="space-y-1.5 px-5 py-4 text-xs">
                            <div className="text-zinc-300">
                              <span className="text-zinc-500">Orders:</span>{" "}
                              <span className="font-medium tabular-nums">
                                {r.ordersToday} / {r.ordersTotal}
                              </span>
                            </div>
                            <div className="text-zinc-300">
                              <span className="text-zinc-500">Today:</span>{" "}
                              <span className="font-medium text-zinc-100 tabular-nums">
                                {formatInrClient(r.salesTodayPaise)}
                              </span>
                            </div>
                            <div className="text-zinc-400">
                              <span className="text-zinc-500">Total:</span>{" "}
                              <span className="tabular-nums">{formatInrClient(r.salesTotalPaise)}</span>
                            </div>
                          </td>

                          <td className="space-y-1.5 px-5 py-4 text-xs">
                            <div className="text-zinc-300">
                              <span className="text-zinc-500">Devices:</span>{" "}
                              <span className="font-medium tabular-nums">
                                {r.devicesOnline}/{r.devicesTotal}
                              </span>{" "}
                              <span className="text-zinc-500">(req {r.devicesNeeded})</span>
                            </div>
                            <div className="text-zinc-300">
                              <span className="text-zinc-500">Loyalty:</span>{" "}
                              <span className="tabular-nums">
                                {r.loyaltyMembers} members · {r.loyaltyPointsOutstanding.toLocaleString("en-IN")} pts
                              </span>
                            </div>
                          </td>

                          <td className="px-5 py-4 text-right">
                            <div className="inline-flex flex-col items-end gap-1.5">
                              <Link
                                href={`/admin/restaurants/${encodeURIComponent(r.id)}`}
                                prefetch={false}
                                onClick={(e) => {
                                  e.preventDefault();
                                  openRestaurantDetail(r.id);
                                }}
                                className="w-28 cursor-pointer rounded-lg border border-[#d7fe3b]/40 bg-[#d7fe3b]/10 px-2.5 py-1.5 text-center text-xs font-semibold text-[#d7fe3b] transition hover:bg-[#d7fe3b]/20"
                              >
                                View details
                              </Link>
                              <button
                                type="button"
                                disabled={!canOnboard || isPending}
                                onClick={() => {
                                  const run = () =>
                                    runAction(
                                      () => setRestaurantActiveAction(r.id, !r.active),
                                      `${r.name} marked ${!r.active ? "active" : "inactive"}.`,
                                    );
                                  if (r.active) {
                                    setConfirm({
                                      title: `Deactivate ${r.name}?`,
                                      body: "Owner and kitchen logins for this restaurant will stop working until you activate it again. No data is deleted.",
                                      confirmLabel: "Deactivate",
                                      run,
                                    });
                                  } else {
                                    run();
                                  }
                                }}
                                className={`w-28 ${subtleBtn}`}
                              >
                                {r.active ? "Deactivate" : "Activate"}
                              </button>
                              <button
                                type="button"
                                disabled={!canOnboard || isPending}
                                onClick={() =>
                                  setConfirm({
                                    title: `Move ${r.name} to Trash / Bin?`,
                                    body: "The restaurant can no longer sign in. Orders, bills and loyalty data stay intact and you can restore it from the Trash / Bin tab.",
                                    confirmLabel: "Move to Bin",
                                    danger: true,
                                    run: () =>
                                      runAction(
                                        () => moveRestaurantToBinAction(r.id),
                                        `Moved ${r.name} to Trash / Bin.`,
                                      ),
                                  })
                                }
                                className={`w-28 ${dangerBtn} px-2.5`}
                              >
                                Move to Bin
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === "trash" && (
            <div className={`overflow-hidden ${panel}`}>
              <div className="border-b border-zinc-900 px-5 py-4">
                <h2 className={sectionTitle}>Soft-Deleted Restaurants (Bin)</h2>
                <p className={sectionSub}>
                  Trashed restaurants cannot sign in. You can restore them or permanently delete all of their data.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className={theadCls}>
                    <tr>
                      <th className="px-5 py-3.5">Restaurant</th>
                      <th className="px-5 py-3.5">Owner &amp; Contact</th>
                      <th className="px-5 py-3.5">Plan</th>
                      <th className="px-5 py-3.5">Historical Orders / Sales</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {trashRestaurants.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-sm text-zinc-500">
                          Trash / Bin is empty.
                        </td>
                      </tr>
                    )}
                    {trashRestaurants.map((r) => (
                      <tr key={r.id} className="transition hover:bg-zinc-900/60">
                        <td className="px-5 py-4">
                          <Link
                            href={`/admin/restaurants/${encodeURIComponent(r.id)}`}
                            prefetch={false}
                            onClick={(e) => {
                              e.preventDefault();
                              openRestaurantDetail(r.id);
                            }}
                            className="cursor-pointer font-medium text-zinc-100 underline-offset-4 transition hover:text-[#d7fe3b] hover:underline"
                          >
                            {r.name}
                          </Link>
                          <div className="font-mono text-xs text-zinc-500">{r.id}</div>
                        </td>
                        <td className="px-5 py-4 text-xs text-zinc-400">
                          {r.ownerName ?? "—"}
                          {r.email ? ` · ${r.email}` : ""}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                              PLAN_BADGE[r.plan] ?? PLAN_BADGE.starter
                            }`}
                          >
                            {planLabel(r.plan)}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-xs text-zinc-300 tabular-nums">
                          {r.ordersTotal} orders · {formatInrClient(r.salesTotalPaise)}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={!canOnboard || isPending}
                              onClick={() =>
                                runAction(
                                  () => restoreRestaurantAction(r.id),
                                  `Restored ${r.name} from Bin.`,
                                )
                              }
                              className={limeBtnSm}
                            >
                              Restore Tenant
                            </button>
                            <button
                              type="button"
                              disabled={!canOnboard || isPending}
                              onClick={() =>
                                setConfirm({
                                  title: `Permanently delete ${r.name}?`,
                                  body: "This permanently deletes the restaurant, its login accounts, tables, menu items, orders, bills, devices, and loyalty records from the database. This cannot be undone.",
                                  confirmLabel: "Delete Permanently",
                                  danger: true,
                                  run: () =>
                                    runAction(
                                      () => permanentlyDeleteRestaurantAction(r.id),
                                      `Permanently deleted ${r.name}.`,
                                    ),
                                })
                              }
                              className={dangerBtn}
                            >
                              Delete Permanently
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "settings" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-serif text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
                  Admin Settings
                </h2>
                <p className="mt-1 text-sm text-zinc-400">
                  Manage your admin profile, logo, and contact details.
                </p>
              </div>

              <AdminSettingsForm
                initialValues={settings}
                sessionMeta={{ role: "admin", restaurantId: "" }}
                onSaved={setSettings}
              />
            </div>
          )}
        </main>
      </div>

      {confirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center px-4"
          role="alertdialog"
          aria-modal="true"
          aria-label={confirm.title}
        >
          <button
            type="button"
            aria-label="Cancel"
            className="fixed inset-0 cursor-pointer bg-black/80"
            onClick={() => setConfirm(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-950 p-6 shadow-[0_0_50px_rgba(215,254,59,0.08)]">
            <h3 className="font-serif text-lg font-bold text-zinc-50">{confirm.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">{confirm.body}</p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button type="button" onClick={() => setConfirm(null)} className={subtleBtn}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const run = confirm.run;
                  setConfirm(null);
                  run();
                }}
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  confirm.danger
                    ? "bg-red-500 text-white hover:bg-red-400"
                    : "bg-[#d7fe3b] text-black shadow-[0_0_16px_rgba(215,254,59,0.25)] hover:opacity-90"
                }`}
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}