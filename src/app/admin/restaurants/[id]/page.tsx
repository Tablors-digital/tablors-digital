import { notFound, redirect } from "next/navigation";
import { getDbSession, getDemoSession } from "@/server/modules/auth/session";
import { getRestaurantDetail } from "@/server/modules/admin/overview";
import { getRestaurantCatalog } from "@/server/modules/admin/activity";
import { planLabel } from "@/server/modules/admin/plans";
import RestaurantDetailTabs from "./restaurant-detail-tabs";
import { isTabKey, type TabKey } from "./restaurant-detail-utils";

export const dynamic = "force-dynamic";

const DEMO_ADMIN_ALLOWED =
  process.env.NODE_ENV !== "production" && process.env.ALLOW_DEMO_ADMIN === "true";

export default async function AdminRestaurantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const dbSession = await getDbSession();
  const session = dbSession ?? (DEMO_ADMIN_ALLOWED ? await getDemoSession() : null);
  if (!session) redirect("/login");
  if (String(session.role) !== "admin") redirect("/owner");

  const { id } = await params;
  const { tab } = await searchParams;
  const decodedId = decodeURIComponent(id);
  const activeTab: TabKey = isTabKey(tab) ? tab : "overview";

  const [detail, catalog] = await Promise.all([
    getRestaurantDetail(decodedId),
    getRestaurantCatalog(decodedId),
  ]);

  if (!detail) notFound();

  return (
    <RestaurantDetailTabs
      detail={detail}
      catalog={catalog}
      planName={planLabel(detail.restaurant.plan)}
      activeTab={activeTab}
    />
  );
}