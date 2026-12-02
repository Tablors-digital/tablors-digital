import { randomBytes, scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, verifyPassword } from "@/server/modules/auth/password";

// Legacy onboarding wrote `scrypt$<salt>$<derived>`; the exact encodings are not recorded,
// so every plausible variant must verify.
describe("verifyPassword", () => {
  it("verifies and flags Argon2id hashes", async () => {
    const h = await hashPassword("Secret123");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "Secret123")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
    expect(needsRehash(h)).toBe(false);
  });

  const salt = randomBytes(16);
  const variants: Record<string, string> = {
    "hex salt used as text, hex derived": (() => {
      const s = salt.toString("hex");
      return `scrypt$${s}$${scryptSync("Pass1234", s, 64).toString("hex")}`;
    })(),
    "hex salt as bytes, hex derived": `scrypt$${salt.toString("hex")}$${scryptSync("Pass1234", salt, 64).toString("hex")}`,
    "base64 salt as bytes, base64 derived": `scrypt$${salt.toString("base64")}$${scryptSync("Pass1234", salt, 32).toString("base64")}`,
  };
  for (const [name, hash] of Object.entries(variants)) {
    it(`verifies legacy scrypt: ${name}`, async () => {
      expect(await verifyPassword(hash, "Pass1234")).toBe(true);
      expect(await verifyPassword(hash, "Pass12345")).toBe(false);
      expect(needsRehash(hash)).toBe(true);
    });
  }

  it("rejects malformed hashes without throwing", async () => {
    expect(await verifyPassword("scrypt$$", "x")).toBe(false);
    expect(await verifyPassword("garbage", "x")).toBe(false);
  });
});
