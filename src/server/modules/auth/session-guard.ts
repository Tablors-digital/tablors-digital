import "server-only";

import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/server/db/client";
import { sessions, users } from "@/server/db/schema";
import { DB_SESSION_COOKIE, type DemoSession } from "./session";
import { isDemoRole, type DemoRole } from "./demo-auth";

export class TenantAuthError extends Error {
  readonly status: 401 | 403 | 404;
  constructor(status: 401 | 403 | 404, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Strictly reads the opaque DB-backed session cookie. Never falls back to an
 * unauthenticated role cookie or a default restaurant in production/isolation checks.
 */
export async function getStrictSession(): Promise<DemoSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(DB_SESSION_COOKIE)?.value;
  if (!token) return null;

  const now = new Date();
  const [row] = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      restaurantId: users.restaurantId,
      role: users.role,
      email: users.email,
      name: users.name,
      active: users.active,
      lockedUntil: users.lockedUntil,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.id, token), gt(sessions.expiresAt, now)))
    .limit(1);

  if (!row || !row.active) return null;
  if (row.lockedUntil && row.lockedUntil > now) return null;
  if (!isDemoRole(row.role)) return null;

  return {
    role: row.role as DemoRole,
    restaurantId: row.restaurantId,
    userId: row.userId,
    email: row.email,
    name: row.name,
  };
}

export async function requireAuthenticatedSession(): Promise<DemoSession> {
  const session = await getStrictSession();
  if (!session) {
    throw new TenantAuthError(401, "Authentication required");
  }
  return session;
}

export function assertSameTenant(
  session: DemoSession,
  targetRestaurantId: string,
  resourceLabel = "resource",
): void {
  if (session.role === "admin" || (session.role as string) === "super_admin") {
    return;
  }
  if (!targetRestaurantId || session.restaurantId !== targetRestaurantId) {
    throw new TenantAuthError(
      403,
      `Cross-tenant access denied for ${resourceLabel}`,
    );
  }
}