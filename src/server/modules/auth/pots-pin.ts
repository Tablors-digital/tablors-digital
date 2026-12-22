import "server-only";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDoc, putDoc } from "@/server/modules/data/documents";

export const POTS_PIN_COOKIE = "tablors_pots_pin_verified";
const COLLECTION = "owner_security";
const DOCUMENT_ID = "financial_pots_pin";
const scrypt = promisify(scryptCallback);
type StoredPin = { hash: string; updatedAt: string };

function hashIsValid(hash: unknown): hash is string {
  return typeof hash === "string" && /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(hash);
}

async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(pin, salt, 32)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

async function verifyPinHash(pin: string, hash: string): Promise<boolean> {
  const [salt, hex] = hash.split(":");
  const expected = Buffer.from(hex, "hex");
  const actual = (await scrypt(pin, salt, expected.length)) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

/** Persist the salted PIN hash per authenticated restaurant, never in a browser cookie. */
export async function setCustomPotsPin(restaurantId: string, newPin: string): Promise<void> {
  if (!restaurantId.trim()) throw new Error("Restaurant is required.");
  const pin = newPin.trim();
  if (!isValidPinFormat(pin)) throw new Error("PIN must be 4 to 6 digits.");
  await putDoc<StoredPin>(restaurantId, COLLECTION, DOCUMENT_ID, {
    hash: await hashPin(pin),
    updatedAt: new Date().toISOString(),
  });
}

/** Existing browser-only PINs must be reset once; production has no shared default PIN. */
export async function checkPotsPin(pin: string, restaurantId?: string): Promise<boolean> {
  const trimmed = pin.trim();
  if (!restaurantId?.trim() || !isValidPinFormat(trimmed)) return false;
  // DB errors propagate rather than falling back to an old PIN.
  const saved = await getDoc<StoredPin>(restaurantId, COLLECTION, DOCUMENT_ID);
  if (saved !== null) {
    return hashIsValid(saved.hash) && await verifyPinHash(trimmed, saved.hash);
  }
  // A default PIN is only available to the non-production demo restaurant.
  const demoPin = process.env.POTS_DEMO_PIN ?? "2358";
  return process.env.NODE_ENV !== "production" && restaurantId === "demo-restaurant" && trimmed === demoPin;
}
