import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const STAFF_PIN_COOKIE = "tablors_staff_pin_verified";
const CUSTOM_STAFF_PIN_COOKIE = "tablors_staff_pin_hash";

const DEMO_STAFF_PIN = process.env.STAFF_DEMO_PIN ?? "2358";

function signingSecret(): string {
  return (
    process.env.PIN_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.AUTH_SECRET ||
    "dev-only-pin-session-secret"
  ).trim();
}

const sign = (payload: string) =>
  createHmac("sha256", signingSecret()).update(payload).digest("base64url");

function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, stored: string): boolean {
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const a = Buffer.from(hex, "hex");
  const b = scryptSync(pin, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

/** Stores a new per-restaurant hashed Staff PIN. */
export async function setCustomStaffPin(restaurantId: string, newPin: string): Promise<void> {
  const trimmed = newPin.trim();
  if (!isValidPinFormat(trimmed)) {
    throw new Error("PIN must be 4 to 6 digits.");
  }
  const payload = `${restaurantId}.${hashPin(trimmed)}`;
  const token = `${payload}.${sign(payload)}`;
  const cookieStore = await cookies();
  cookieStore.set(CUSTOM_STAFF_PIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365, // 1 year
  });
}

/** Checks the restaurant's custom Staff PIN if configured, otherwise falls back to the demo PIN. */
export async function checkStaffPin(pin: string, restaurantId?: string): Promise<boolean> {
  const trimmed = pin.trim();
  if (!trimmed) return false;

  if (restaurantId) {
    const cookieStore = await cookies();
    const raw = cookieStore.get(CUSTOM_STAFF_PIN_COOKIE)?.value;
    if (raw) {
      const lastDot = raw.lastIndexOf(".");
      if (lastDot > 0) {
        const payload = raw.slice(0, lastDot);
        const sig = raw.slice(lastDot + 1);
        const a = Buffer.from(sig);
        const b = Buffer.from(sign(payload));
        if (a.length === b.length && timingSafeEqual(a, b)) {
          const firstDot = payload.indexOf(".");
          const storedRid = payload.slice(0, firstDot);
          const storedHash = payload.slice(firstDot + 1);
          if (storedRid === restaurantId) {
            return verifyPinHash(trimmed, storedHash);
          }
        }
      }
    }
  }

  return trimmed === DEMO_STAFF_PIN;
}