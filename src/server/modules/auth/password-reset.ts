import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { withAuthDb } from "@/server/db/client";
import { passwordResetTokens, restaurants, sessions, users } from "@/server/db/schema";
import { hashOpaqueToken, recordAuditLog } from "@/server/modules/tenant/context";
import { checkRateLimit } from "@/server/modules/leads/rate-limit";
import { checkPasswordPolicy, isValidEmail, randomToken } from "./credentials";
import { appBaseUrl, sendMail } from "./mailer";
import { hashPassword } from "./password";

const RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes
const IDENTIFIER_MAX = 120;

export const GENERIC_RESET_MESSAGE =
  "If an account exists for that email or username, we've sent a password reset link to the registered email address. It expires in 30 minutes.";

type ResetTarget = {
  userId: string;
  userName: string;
  username: string | null;
  role: string;
  restaurantId: string | null;
  restaurantName: string | null;
  /** Where the link is sent. For kitchen accounts this is the OWNER's email. */
  mailTo: string;
  isKitchen: boolean;
};

/** Owner email for a tenant: restaurants.email first, else an active owner login's email. */
async function resolveOwnerEmail(restaurantId: string): Promise<{ email: string | null; restaurantName: string | null }> {
  const [r] = await withAuthDb((tx) => tx
    .select({ email: restaurants.email, name: restaurants.name })
    .from(restaurants)
    .where(and(eq(restaurants.id, restaurantId), sql`deleted_at is null`))
    .limit(1));
  if (!r) return { email: null, restaurantName: null };
  if (r.email && isValidEmail(r.email.trim().toLowerCase())) {
    return { email: r.email.trim().toLowerCase(), restaurantName: r.name };
  }
  const [owner] = await withAuthDb((tx) => tx
    .select({ email: users.email })
    .from(users)
    .where(
      and(
        eq(users.restaurantId, restaurantId),
        eq(users.role, "owner"),
        eq(users.active, true),
        isNotNull(users.email),
      ),
    )
    .limit(1));
  return { email: owner?.email ? owner.email.trim().toLowerCase() : null, restaurantName: r.name };
}

async function resolveTarget(identifier: string): Promise<ResetTarget | null> {
  // ── Email path: unchanged behaviour (account's own email) ──
  if (identifier.includes("@")) {
    const [u] = await withAuthDb((tx) => tx
      .select({
        id: users.id, name: users.name, username: users.username, email: users.email,
        active: users.active, restaurantId: users.restaurantId, role: users.role,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${identifier}`)
      .limit(1));
    if (!u || !u.active || !u.email) return null;
    // A kitchen login's own address is a placeholder: always mail the owner instead.
    if (String(u.role) === "kitchen" && u.restaurantId) {
      const { email: ownerEmail, restaurantName } = await resolveOwnerEmail(u.restaurantId);
      if (!ownerEmail) return null;
      return {
        userId: u.id, userName: u.name, username: u.username, role: String(u.role),
        restaurantId: u.restaurantId, restaurantName, mailTo: ownerEmail, isKitchen: true,
      };
    }
    return {
      userId: u.id, userName: u.name, username: u.username, role: String(u.role),
      restaurantId: u.restaurantId, restaurantName: null, mailTo: u.email, isKitchen: false,
    };
  }

  // ── Username path: owner or kitchen login, resolved to the OWNER's email ──
  const rows = await withAuthDb((tx) => tx
    .select({
      id: users.id, name: users.name, username: users.username, email: users.email,
      active: users.active, restaurantId: users.restaurantId, role: users.role,
    })
    .from(users)
    .where(and(sql`lower(${users.username}) = ${identifier}`, inArray(users.role, ["owner", "kitchen"])))
    .limit(2));

  // Usernames are only safe to use if they identify exactly one account.
  if (rows.length > 1) {
    console.warn("[password-reset] ambiguous username, ignoring request");
    return null;
  }
  const u = rows[0];
  if (!u || !u.active || !u.restaurantId) return null;

  const { email: ownerEmail, restaurantName } = await resolveOwnerEmail(u.restaurantId);
  const isKitchen = String(u.role) === "kitchen";
  const mailTo = isKitchen ? ownerEmail : (u.email ?? ownerEmail);
  if (!mailTo) return null;

  return {
    userId: u.id, userName: u.name, username: u.username, role: String(u.role),
    restaurantId: u.restaurantId, restaurantName, mailTo, isKitchen,
  };
}

/**
 * Starts a reset from an email OR an account username.
 * Always resolves the same way whether or not the account exists, so it can't be
 * used to discover which emails/usernames have accounts.
 */
export async function requestPasswordReset(
  rawIdentifier: string,
  clientKey: string,
): Promise<{ ok: boolean; message: string }> {
  const identifier = rawIdentifier.trim().toLowerCase();
  if (!identifier) return { ok: false, message: "Enter your owner email or account username." };
  if (identifier.length > IDENTIFIER_MAX) return { ok: false, message: "That value is too long." };
  if (identifier.includes("@") && !isValidEmail(identifier)) {
    return { ok: false, message: "Enter a valid email address or an account username." };
  }

  const byId = checkRateLimit(`pwreset:id:${identifier}`, { maxRequests: 3, windowSeconds: 3600 });
  const byClient = checkRateLimit(`pwreset:ip:${clientKey}`, { maxRequests: 10, windowSeconds: 3600 });
  if (!byId.allowed || !byClient.allowed) {
    return { ok: false, message: "Too many reset requests. Please try again in an hour." };
  }

  const target = await resolveTarget(identifier);

  // Terminal-only diagnostics: never shown to the person using the form.
  if (!target) {
    console.warn(`[password-reset] no active account matched "${identifier}" - no email sent`);
  } else {
    console.info(`[password-reset] account found, sending reset mail to ${target.mailTo}`);
  }

  if (target) {
    const token = randomToken(32);
    // One live token per user: invalidate earlier unused ones, then insert, atomically.
    await withAuthDb(async (tx) => {
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordResetTokens.userId, target.userId), isNull(passwordResetTokens.usedAt)));
      await tx.insert(passwordResetTokens).values({
        id: `prt_${randomUUID()}`,
        userId: target.userId, // the matched account (e.g. the kitchen login)
        tokenHash: hashOpaqueToken(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      });
    });

    const link = `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    const rest = target.restaurantName ?? "your restaurant";
    const who = target.username ?? target.userName;

    const subject = target.isKitchen
      ? `Reset the Kitchen Display password for ${rest}`
      : "Reset your Tablor's password";
    const text = target.isKitchen
      ? `Hello,\n\nA password reset was requested for the Kitchen Display account "${who}" at ${rest}.\n\nUse this link to choose a new Kitchen password (valid for 30 minutes, one use):\n${link}\n\nIf you didn't expect this, ignore this email — the kitchen password is unchanged.`
      : `Hi ${target.userName},\n\nUse this link to choose a new password (valid for 30 minutes, one use):\n${link}\n\nIf you didn't ask for this, ignore this email — your password is unchanged.`;
    const html = target.isKitchen
      ? `<p>Hello,</p><p>A password reset was requested for the Kitchen Display account <strong>${escapeHtml(who)}</strong> at <strong>${escapeHtml(rest)}</strong>.</p><p><a href="${link}">Choose a new Kitchen password</a> (valid for 30 minutes, single use).</p><p>If you didn't expect this, ignore this email — the kitchen password is unchanged.</p>`
      : `<p>Hi ${escapeHtml(target.userName)},</p><p><a href="${link}">Choose a new password</a> (valid for 30 minutes, single use).</p><p>If you didn't ask for this, ignore this email — your password is unchanged.</p>`;

    try {
      await sendMail({ to: target.mailTo, subject, text, html });
      console.info(`[password-reset] mail sent OK to ${target.mailTo}`);
    } catch (err) {
      // Never reveal delivery problems to the requester; operators see the log.
      console.error("[password-reset] mail delivery failed", err);
    }
    await recordAuditLog({
      restaurantId: target.restaurantId,
      actorUserId: target.userId,
      actorRole: target.role,
      action: "auth.password_reset_requested",
      targetType: "user",
      targetId: target.userId,
    });
  }
  return { ok: true, message: GENERIC_RESET_MESSAGE };
}

export async function isResetTokenValid(token: string): Promise<boolean> {
  if (!token) return false;
  const [row] = await withAuthDb((tx) => tx
    .select({ id: passwordResetTokens.id })
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, hashOpaqueToken(token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .limit(1));
  return Boolean(row);
}

/** Saves the new Argon2id hash, burns the token, unlocks the account and signs out every device. */
export async function completePasswordReset(token: string, newPassword: string): Promise<{ ok: boolean; message: string }> {
  const policy = checkPasswordPolicy(newPassword);
  if (!policy.ok) return { ok: false, message: policy.message };

  const newHash = await hashPassword(newPassword);
  const tokenHash = hashOpaqueToken(token);

  const result = await withAuthDb(async (tx) => {
    // Atomic claim: only one concurrent request can flip used_at from NULL.
    const [claimed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .returning({ userId: passwordResetTokens.userId });
    if (!claimed) return null;

    const [user] = await tx
      .update(users)
      .set({ passwordHash: newHash, failedAttempts: 0, lockedUntil: null, updatedAt: sql`now()` })
      .where(and(eq(users.id, claimed.userId), eq(users.active, true)))
      .returning({ id: users.id, restaurantId: users.restaurantId, role: users.role });
    if (!user) return null;

    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    return user;
  });

  if (!result) return { ok: false, message: "This reset link is invalid or has expired. Request a new one." };

  await recordAuditLog({
    restaurantId: result.restaurantId,
    actorUserId: result.id,
    actorRole: String(result.role),
    action: "auth.password_reset_completed",
    targetType: "user",
    targetId: result.id,
  });
  return { ok: true, message: "Password updated. You can sign in now." };
}

function escapeHtml(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}