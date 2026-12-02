import { createHash, randomUUID } from "node:crypto";
import { cache } from "react";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withAuthDb, withDbRetry } from "@/server/db/client";
import { restaurants, sessions, users } from "@/server/db/schema";
import { isDemoRole, roleHome, SESSION_COOKIE, type DemoRole } from "./demo-auth";
import { hasPermission, type Permission } from "./permissions";

export const DEMO_RESTAURANT_ID = "demo-restaurant";
export const DB_SESSION_COOKIE = "tablors_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

// The role-only cookie is accepted outside production, unless explicitly allowed.
const DEMO_COOKIE_ALLOWED =
  process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_LOGIN === "true";

export type DemoSession = {
  role: DemoRole;
  restaurantId: string;
  userId?: string;
  email?: string;
  name?: string;
};

// The DB stores only a hash of the token, so a DB leak does not leak live sessions.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function querySessionRow(token: string, now: Date) {
  return withAuthDb((tx) => tx
    .select({
      sessionId: sessions.id,
      userId: users.id,
      restaurantId: users.restaurantId,
      role: users.role,
      email: users.email,
      name: users.name,
      active: users.active,
      lockedUntil: users.lockedUntil,
      restaurantActive: restaurants.active,
      restaurantDeletedAt: restaurants.deletedAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(restaurants, eq(users.restaurantId, restaurants.id))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, now)))
    .limit(1));
}

// cache() makes the session query run once per request, even when the layout,
// the page and requirePermission all call it.
export const getDbSession = cache(async (): Promise<DemoSession | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(DB_SESSION_COOKIE)?.value;
  if (!token) return null;

  const now = new Date();

  // A dropped pooled connection must never look like "logged out" and must not
  // crash the page: retry once (with back-off), then surface the error.
  const rows = await withDbRetry(() => querySessionRow(token, now), 1);

  const row = rows[0];
  if (!row || !row.active) return null;
  if (row.lockedUntil && row.lockedUntil > now) return null;

  const rawRole = String(row.role);
  const normalizedRole: DemoRole | null =
    rawRole === "super_admin" ? "admin" : isDemoRole(rawRole) ? rawRole : null;

  if (!normalizedRole) return null;

  // Non-admin tenant users cannot access dashboards if their restaurant is inactive or in the Bin.
  if (normalizedRole !== "admin" && row.restaurantId) {
    if (row.restaurantActive === false || row.restaurantDeletedAt !== null) {
      return null;
    }
  }

  return {
    role: normalizedRole,
    restaurantId: row.restaurantId ?? "",
    userId: row.userId,
    email: row.email,
    name: row.name,
  };
});

export async function createDbSession(userId: string, restaurantId: string): Promise<string> {
  const token = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await withAuthDb((tx) =>
    tx.insert(sessions).values({
      id: hashToken(token),
      userId,
      restaurantId,
      expiresAt,
    }),
  );
  const cookieStore = await cookies();
  cookieStore.set(DB_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return token;
}

export async function destroyDbSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(DB_SESSION_COOKIE)?.value;
  if (token) {
    await withAuthDb((tx) => tx.delete(sessions).where(eq(sessions.id, hashToken(token)))).catch(() => {});
  }
  cookieStore.delete(DB_SESSION_COOKIE);
  cookieStore.delete(SESSION_COOKIE);
}

export async function getDemoRole(
  preloadedDbSession?: DemoSession | null,
): Promise<DemoRole | null> {
  const dbSess = preloadedDbSession !== undefined ? preloadedDbSession : await getDbSession();
  if (dbSess) return dbSess.role;
  if (!DEMO_COOKIE_ALLOWED) return null;
  const cookieStore = await cookies();
  const value = cookieStore.get(SESSION_COOKIE)?.value;
  return isDemoRole(value) ? value : null;
}

export async function getDemoSession(): Promise<DemoSession | null> {
  const dbSess = await getDbSession();
  if (dbSess) return dbSess;
  const role = await getDemoRole(null);
  return role ? { role, restaurantId: DEMO_RESTAURANT_ID } : null;
}

export async function requirePermission(permission: Permission): Promise<DemoSession> {
  const session = await getDemoSession();
  if (!session) redirect("/login");
  if (!hasPermission(session.role, permission)) redirect(roleHome[session.role]);
  return session;
}