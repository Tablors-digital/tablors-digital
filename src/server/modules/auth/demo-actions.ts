"use server";

import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withAuthDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import {
  checkDemoCredentials,
  isDemoRole,
  roleHome,
  SESSION_COOKIE,
  type DemoRole,
} from "./demo-auth";
import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from "./password";
import { createDbSession, destroyDbSession } from "./session";
import { withTimeout } from "./with-timeout";

export type DemoLoginState =
  | { status: "idle" }
  | { status: "error"; message: string };

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const GENERIC_ERROR = "Incorrect username or password.";

// Static demo credentials only work outside production, unless explicitly allowed.
const DEMO_LOGIN_ALLOWED =
  process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_LOGIN === "true";

function isRedirectError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && "digest" in err);
}

/** Host of DATABASE_URL only (never the user, password or path). */
function dbHostForLog(): string {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname || "empty";
  } catch {
    return "invalid-url";
  }
}

async function findUserByIdentifier(identifier: string, isEmail: boolean) {
  const runQuery = () =>
    withTimeout(
      withAuthDb((tx) =>
        tx
          .select()
          .from(users)
          .where(
            // Case-insensitive on both paths: onboarding keeps usernames as typed
            // (e.g. "Niharika"), the form value is lowercased.
            isEmail
              ? sql`lower(${users.email}) = ${identifier}`
              : sql`lower(${users.username}) = ${identifier}`,
          )
          .limit(1),
      ),
    );

  try {
    return await runQuery();
  } catch (firstErr) {
    if (isRedirectError(firstErr)) throw firstErr;
    // Retry once in case a pooled/idle connection just woke up or recycled.
    await new Promise((r) => setTimeout(r, 350));
    return runQuery();
  }
}

async function setRoleCookie(role: DemoRole) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

/**
 * Sign-in rules:
 *  - Accounts created by the platform admin (they have a username) sign in with
 *    USERNAME + password. Their email is only used for "Forgot password?".
 *  - Super-admin and legacy accounts without a username sign in with EMAIL + password.
 *  - Static demo credentials work only when DEMO_LOGIN_ALLOWED and DISABLE_DEMO_LOGIN !== "true".
 */
export async function demoLogin(
  _prevState: DemoLoginState,
  formData: FormData,
): Promise<DemoLoginState> {
  const identifier = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!identifier || !password) {
    return { status: "error", message: "Enter your username and password." };
  }

  const isEmail = identifier.includes("@");

  try {
    const [user] = await findUserByIdentifier(identifier, isEmail);

    // DEBUG (safe): no passwords or hashes are logged.
    console.log("[auth] login lookup", {
      identifierLength: identifier.length,
      isEmail,
      found: Boolean(user),
      active: user?.active ?? null,
      hasHash: Boolean(user?.passwordHash),
      dbHost: dbHostForLog(),
    });

    // Email sign-in is only for accounts that have no username (super admin / legacy).
    const eligible = user && (!isEmail || !user.username);

    if (eligible) {
      const now = new Date();
      if (!user.active || !user.passwordHash) {
        console.log("[auth] login rejected: inactive or no password hash");
        await burnPasswordCheck(password);
        return { status: "error", message: GENERIC_ERROR };
      }
      if (user.lockedUntil && user.lockedUntil > now) {
        console.log("[auth] login rejected: account locked");
        return {
          status: "error",
          message: "Account temporarily locked. Try again in a few minutes or reset your password.",
        };
      }

      if (await verifyPassword(user.passwordHash, password)) {
        const rawRole = String(user.role);
        const mappedRole: DemoRole =
          rawRole === "super_admin" ? "admin" : isDemoRole(rawRole) ? rawRole : "owner";

        // Silently upgrade legacy scrypt$ hashes to Argon2id after a good sign-in.
        const upgradedHash = needsRehash(user.passwordHash)
          ? await hashPassword(password)
          : null;
        await withTimeout(
          withAuthDb((tx) =>
            tx
              .update(users)
              .set({
                failedAttempts: 0,
                lockedUntil: null,
                ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
              })
              .where(eq(users.id, user.id)),
          ),
        );
        await withTimeout(createDbSession(user.id, user.restaurantId ?? ""));
        console.log("[auth] login ok, redirecting", { role: mappedRole });
        // No role cookie for real users: getDbSession() already supplies the role.
        redirect(roleHome[mappedRole]);
      }

      console.log("[auth] login rejected: wrong password");
      const attempts = user.failedAttempts + 1;
      await withTimeout(
        withAuthDb((tx) =>
          tx
            .update(users)
            .set({
              failedAttempts: attempts >= MAX_FAILED_ATTEMPTS ? 0 : attempts,
              lockedUntil:
                attempts >= MAX_FAILED_ATTEMPTS
                  ? new Date(now.getTime() + LOCK_MS)
                  : user.lockedUntil,
            })
            .where(eq(users.id, user.id)),
        ),
      );
      return { status: "error", message: GENERIC_ERROR };
    }

    if (user) {
      // Found by email but the account signs in with a username.
      console.log("[auth] login rejected: email used for a username account");
      await burnPasswordCheck(password);
      return { status: "error", message: GENERIC_ERROR };
    }

    console.log("[auth] login: no user found for identifier");
  } catch (err) {
    // Re-throw Next.js redirect errors so navigation works normally.
    if (isRedirectError(err)) {
      throw err;
    }
    console.error("[auth] demoLogin failed", err);
    return {
      status: "error",
      message: "Database connection took too long or timed out. Please try again.",
    };
  }

  // Static demo credentials (admin / demo-admin, owner / demo-owner, ...).
  if (!isEmail && DEMO_LOGIN_ALLOWED && process.env.DISABLE_DEMO_LOGIN !== "true") {
    const role = checkDemoCredentials(identifier, password);
    if (role) {
      await destroyDbSession().catch(() => {});
      await setRoleCookie(role);
      redirect(roleHome[role]);
    }
  }

  await burnPasswordCheck(password);
  return { status: "error", message: GENERIC_ERROR };
}

export async function demoLogout() {
  await destroyDbSession().catch(() => {});
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login");
}