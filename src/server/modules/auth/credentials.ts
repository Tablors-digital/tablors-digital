import { randomBytes, randomInt } from "node:crypto";

/**
 * Pure credential generators (no I/O) so they can be unit-tested.
 * Everything here uses node:crypto, never Math.random.
 */

// Unambiguous alphabets: no 0/O, 1/l/I so credentials survive being read aloud or retyped.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_=+?";
const ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

function pick(alphabet: string): string {
  return alphabet[randomInt(alphabet.length)];
}

function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Strong random password: guaranteed upper + lower + digit + symbol. */
export function generatePassword(length = 16): string {
  const len = Math.max(12, Math.min(length, 64));
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < len) chars.push(pick(all));
  return shuffle(chars).join("");
}

function randomId(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += pick(ID_ALPHABET);
  return out;
}

/** e.g. `rest_k7m2q9xw4p` — unique key for the restaurant (also the tenant key). */
export function generateRestaurantId(): string {
  return `rest_${randomId(10)}`;
}

/** Lowercase a-z0-9 slug of a name, capped so usernames stay readable. */
export function slugify(input: string, max = 14): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, max);
  return slug.length >= 3 ? slug : "restaurant";
}

export type AccountKind = "owner" | "kitchen";

/** e.g. `spicegarden.owner-k7m` / `spicegarden.kitchen-q2x` */
export function generateUsername(restaurantName: string, kind: AccountKind): string {
  return `${slugify(restaurantName)}.${kind}-${randomId(3)}`;
}

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,39}$/;

/**
 * Kitchen accounts need their own (unique) email, but the platform admin only
 * enters one. We derive a plus-address so reset mail still lands in the
 * owner's inbox: owner@gmail.com -> owner+kitchen-ab12@gmail.com.
 */
export function deriveKitchenEmail(ownerEmail: string, tag: string): string {
  const [local, domain] = ownerEmail.trim().toLowerCase().split("@");
  const base = local.split("+")[0];
  const cleanTag = tag.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return `${base}+kitchen-${cleanTag}@${domain}`;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export type PasswordCheck = { ok: true } | { ok: false; message: string };

/** Policy for user-chosen passwords (reset flow). Generated ones always pass. */
export function checkPasswordPolicy(password: string): PasswordCheck {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: `Use at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: `Use at most ${PASSWORD_MAX_LENGTH} characters.` };
  }
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 3) {
    return {
      ok: false,
      message: "Mix at least three of: lowercase, uppercase, numbers, symbols.",
    };
  }
  return { ok: true };
}

export function isValidEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}
