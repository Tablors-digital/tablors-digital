import { redirect } from "next/navigation";
import { getDbSession } from "@/server/modules/auth/session";
import { demoLogout } from "@/server/modules/auth/demo-actions";
import { getMenuIncludingArchivedDb } from "@/server/modules/data/menu-db";
import { getTablesDb } from "@/server/modules/data/tables-db";
import { listActiveOrders } from "@/server/modules/orders/db-orders";
import { KitchenDashboard } from "@/components/kitchen/kitchen-dashboard";
import { LiveRefresh } from "@/components/live/live-refresh";
import { runWithTenantScope } from "@/server/modules/tenant/context";

export const dynamic = "force-dynamic";

export default async function KitchenPage() {
  const session = await getDbSession();
  if (!session) {
    redirect("/login");
  }

  if (session.role !== "kitchen" && session.role !== "owner") {
    redirect("/login");
  }

  if (!session.restaurantId) {
    redirect("/login");
  }

  const [orders, tables, menu] = await runWithTenantScope(
    {
      restaurantId: session.restaurantId,
      actorUserId: session.userId,
      actorRole: session.role,
    },
    () =>
      Promise.all([
        listActiveOrders(session.restaurantId!),
        getTablesDb(session.restaurantId!),
        getMenuIncludingArchivedDb(session.restaurantId!),
      ]),
  );

  return (
    <>
      <LiveRefresh />

      <KitchenDashboard
        orders={orders}
        tables={tables}
        menu={menu}
        role={session.role}
        signOutAction={demoLogout}
      />
    </>
  );
}