import { demoLogout } from "@/server/modules/auth/demo-actions";
import { getLeadsDb } from "@/server/modules/data/devices-db";
import { requireAdminPage } from "@/server/modules/admin/guard";
import { getPlatformActivity } from "@/server/modules/admin/activity";
import { getAdminSettings } from "@/server/modules/admin/settings-actions";
import {
  getPlatformKpis,
  listAllRestaurantSummaries,
  type PlatformKpis,
} from "@/server/modules/admin/overview";
import { withDbRetry } from "@/server/db/client";
import { AdminTabs } from "./admin-tabs";

export const dynamic = "force-dynamic";

async function load<T>(fn: () => Promise<T>): Promise<T> {
  return await withDbRetry(fn);
}

export default async function AdminPage() {
  const { canMutate } = await requireAdminPage();

  const [kpisResult, restaurants, initialSettings] = await Promise.all([
    load(() => getPlatformKpis()),
    load(() => listAllRestaurantSummaries()),
    load(() => getAdminSettings()),
  ]);

  const [leads, activity] = await Promise.all([
    load(() => getLeadsDb()),
    load(() => getPlatformActivity()),
  ]);

  const kpis: PlatformKpis = kpisResult;

  return (
    <AdminTabs
      kpis={kpis}
      activity={activity}
      liveRestaurants={restaurants.live}
      trashRestaurants={restaurants.trash}
      leads={leads}
      canOnboard={canMutate}
      signOutAction={demoLogout}
      initialSettings={initialSettings}
    />
  );
}