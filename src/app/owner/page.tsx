import { Suspense } from "react";
import { requirePermission } from "@/server/modules/auth/session";
import { getKitchenAccount } from "@/server/modules/owner/kitchen-account";
import KitchenAccountCard from "./kitchen-account-card";
import { getSettings } from "@/server/modules/demo-store/settings";
import {
  getOrdersByCategoryDb,
  getOrdersByHourWindowDb,
  getTodayOverviewDb,
} from "@/server/modules/data/analytics-db";
import { OverviewHeader } from "@/components/dashboard/overview-header";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { MetricStrip } from "@/components/dashboard/metric-strip";
import { AttentionPanel } from "@/components/dashboard/attention-panel";
import { SalesChart } from "@/components/dashboard/sales-chart";
import { OrdersByCategoryChart } from "@/components/dashboard/orders-by-category-chart";
import { LiveOrdersPanel } from "@/components/dashboard/live-orders-panel";
import { RecentOrdersTable } from "@/components/dashboard/recent-orders-table";
import { TableStatusGrid } from "@/components/dashboard/table-status-grid";
import { KitchenStatusPanel } from "@/components/dashboard/kitchen-status-panel";
import { DeviceHealthPanel } from "@/components/dashboard/device-health-panel";
import { TopSellingItems } from "@/components/dashboard/top-selling-items";
import { LiveRefresh } from "@/components/live/live-refresh";
import {
  InsightsPanel,
  InventoryAlertsPanel,
  PaymentsPanel,
  StaffAttendancePanel,
} from "@/components/dashboard/business-panels";

function PanelSkeleton({ className = "h-64" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl border border-[var(--ov-border)] bg-[var(--ov-surface)] ${className}`}
    />
  );
}

export default async function OwnerDashboardPage() {
  const session = await requirePermission("overview");
  const [settings, overview, hourlySeries, categories] = await Promise.all([
    getSettings(session.restaurantId),
    getTodayOverviewDb(session.restaurantId),
    getOrdersByHourWindowDb(session.restaurantId, 11),
    getOrdersByCategoryDb(session.restaurantId),
  ]);
  const restaurantName = settings.name;
  // Only real DB owners have a kitchen login to manage (not demo-cookie sessions).
  const kitchenAccount =
    session.role === "owner" && session.userId
      ? await getKitchenAccount(session.restaurantId)
      : null;

  const averageOrderValueRupees =
    overview.ordersToday > 0
      ? Math.round(overview.salesTodayRupees / overview.ordersToday)
      : 0;

  return (
    <div className="tablor-owner-overview space-y-3 sm:space-y-6">
      <LiveRefresh intervalMs={5000} />

      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <OverviewHeader restaurantName={restaurantName} />
        </div>
        <NotificationBell />
      </div>

      {session.role === "owner" && session.userId && (
        <KitchenAccountCard username={kitchenAccount?.username ?? null} />
      )}

      <MetricStrip
        overview={overview}
        averageOrderValueRupees={averageOrderValueRupees}
        hourlySeries={hourlySeries}
      />

      <Suspense fallback={<PanelSkeleton />}>
        <AttentionPanel />
      </Suspense>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SalesChart points={hourlySeries} />
        </div>

        <div className="lg:col-span-3">
          <OrdersByCategoryChart categories={categories} />
        </div>

        <div className="lg:col-span-4">
          <Suspense fallback={<PanelSkeleton />}>
            <TableStatusGrid />
          </Suspense>
        </div>
      </div>

      <div className="grid gap-3 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <PaymentsPanel />
        </Suspense>
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <StaffAttendancePanel />
        </Suspense>
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <InventoryAlertsPanel />
        </Suspense>
        <Suspense fallback={<PanelSkeleton className="h-48" />}>
          <InsightsPanel />
        </Suspense>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Suspense fallback={<PanelSkeleton />}>
            <RecentOrdersTable />
          </Suspense>
        </div>

        <div className="lg:col-span-5">
          <Suspense fallback={<PanelSkeleton />}>
            <TopSellingItems />
          </Suspense>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Suspense fallback={<PanelSkeleton />}>
          <LiveOrdersPanel />
        </Suspense>
        <Suspense fallback={<PanelSkeleton />}>
          <KitchenStatusPanel />
        </Suspense>
        <Suspense fallback={<PanelSkeleton />}>
          <DeviceHealthPanel />
        </Suspense>
      </div>
    </div>
  );
}