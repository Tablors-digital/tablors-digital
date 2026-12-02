/**
 * Shared by server and client code, so: no "server-only", no secrets, no DB imports.
 */

export const PLANS = [
  { id: "starter", label: "Starter" },
  { id: "growth", label: "Growth" },
  { id: "pro", label: "Pro" },
  { id: "enterprise", label: "Enterprise" },
] as const;

export type PlanId = (typeof PLANS)[number]["id"];

export const PLAN_IDS: readonly string[] = PLANS.map((p) => p.id);

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && PLAN_IDS.includes(value);
}

export function planLabel(id: string): string {
  return PLANS.find((p) => p.id === id)?.label ?? id;
}

export const MAX_TABLES = 200;
export const MAX_DEVICES = 200;

/** Password policy for admin-typed credentials. Generated passwords always satisfy it. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters.`;
  if (pw.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters.`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain at least one letter and one number.";
  return null;
}

/** Sign-in usernames: lowercase letters, digits, dot, dash, underscore. */
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;