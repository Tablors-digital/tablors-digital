import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { withAuthDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { demoCredentials } from "./demo-auth";
import { verifyPassword } from "./password";
import type { DemoSession } from "./session";

/** Use the same password verifier as sign-in; never accept merely a non-empty password. */
export async function verifySessionAccountPassword(session: DemoSession, password: string): Promise<boolean> {
  if (!session?.restaurantId || !password.trim()) return false;
  if (session.userId) {
    try {
      const [row] = await withAuthDb(tx => tx
        .select({ passwordHash: users.passwordHash, active: users.active })
        .from(users)
        .where(and(eq(users.id, session.userId!), eq(users.restaurantId, session.restaurantId)))
        .limit(1));
      return !!row?.active && !!row.passwordHash && await verifyPassword(row.passwordHash, password);
    } catch (error) {
      console.error("[auth] PIN reset password check unavailable", error);
      return false;
    }
  }
  // Role-only demo sessions are not accepted as proof of a real account password.
  if (session.restaurantId !== "demo-restaurant" ||
      (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_LOGIN !== "true")) return false;
  const expected = demoCredentials[session.role]?.password;
  if (!expected) return false;
  const actual = Buffer.from(password), target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}
