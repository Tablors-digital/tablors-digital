import "server-only";

import argon2 from "argon2";
import { scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: string | Buffer,
  keylen: number,
) => Promise<Buffer>;

/**
 * Argon2id with OWASP-recommended minimum parameters (19 MiB, t=2, p=1).
 * Passing the options explicitly means a library default change can never
 * silently weaken new hashes.
 */
const ARGON2ID_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2ID_OPTIONS);
}

/** Possible byte decodings of a stored scrypt field (hex first, then base64/base64url). */
function decodeCandidates(value: string): Buffer[] {
  const out: Buffer[] = [];
  if (value.length % 2 === 0 && /^[0-9a-f]+$/i.test(value)) out.push(Buffer.from(value, "hex"));
  out.push(Buffer.from(value, "base64url"));
  return out;
}

/**
 * Legacy `scrypt$<salt>$<derived>` hashes (tenants created before onboarding used
 * Argon2id). The salt/derived encoding and whether the salt was fed to scryptSync as
 * text or bytes are not recorded, so each plausible combination is tried. The derived
 * length is taken from the stored value, so any key length works.
 */
async function verifyLegacyScrypt(stored: string, plain: string): Promise<boolean> {
  const [, saltPart, derivedPart] = stored.split("$");
  if (!saltPart || !derivedPart) return false;
  const salts: Array<string | Buffer> = [saltPart, ...decodeCandidates(saltPart)];
  for (const expected of decodeCandidates(derivedPart)) {
    if (expected.length === 0) continue;
    for (const salt of salts) {
      const actual = await scrypt(plain, salt, expected.length);
      if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
    }
  }
  return false;
}

/** Verifies Argon2id and legacy scrypt$ hashes. Never throws. */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    if (hash.startsWith("scrypt$")) return await verifyLegacyScrypt(hash, plain);
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/** True for anything that is not Argon2id: re-hash it after a successful sign-in. */
export function needsRehash(hash: string): boolean {
  return !hash.startsWith("$argon2id$");
}

// Verified against when the account doesn't exist so "unknown user" and
// "wrong password" take the same time (prevents username enumeration by timing).
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummyHash ??= hashPassword("tablors-timing-equaliser");
  await verifyPassword(await dummyHash, plain);
}
