import "server-only";

import { redirect } from "next/navigation";
import { getDbSession, getDemoSession } from "@/server/modules/auth/session";
import { recordAuditLog } from "@/server/modules/tenant/context";

/** Demo-cookie admin is for local demos only and must be opted into explicitly. */
const DEMO_ADMIN_ALLOWED = process.env.NODE_ENV !== "production" && process.env.ALLOW_DEMO_ADMIN === "true";

export type AdminContext = {
  /** True only for a real DB session of a super admin. The demo cookie can look, never change. */
  canMutate: boolean;
  userId: string | null;
};

/**
 * For pages. Redirects to /login when signed out and to /owner when the role is not admin
 * (and logs the denial, for every admin page, not only the index).
 */
export async function requireAdminPage(): Promise<AdminContext> {
  const dbSession = await getDbSession();
  const session = dbSession ?? (DEMO_ADMIN_ALLOWED ? await getDemoSession() : null);
  if (!session) redirect("/login");

  if (String(session.role) !== "admin") {
    await recordAuditLog({
      restaurantId: session.restaurantId,
      actorUserId: session.userId ?? null,
      actorRole: session.role,
      action: "super_admin.access_denied",
      targetType: "platform_admin",
      outcome: "deny",
    });
    redirect("/owner");
  }

  return { canMutate: Boolean(dbSession?.userId), userId: dbSession?.userId ?? null };
}

/** For server actions. Returns null when the caller is not a real, signed-in super admin. */
export async function getAdminActor(): Promise<{ userId: string; role: "super_admin" } | null> {
  const session = await getDbSession();
  if (!session?.userId || String(session.role) !== "admin") return null;
  return { userId: session.userId, role: "super_admin" };
}