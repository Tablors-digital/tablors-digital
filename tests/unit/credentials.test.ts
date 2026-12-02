import { describe, expect, it } from "vitest";
import {
  checkPasswordPolicy,
  deriveKitchenEmail,
  generatePassword,
  generateRestaurantId,
  generateUsername,
  USERNAME_PATTERN,
} from "@/server/modules/auth/credentials";

describe("credential generators", () => {
  it("generates strong, unique passwords that satisfy the policy", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(16);
      expect(/[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p)).toBe(true);
      expect(checkPasswordPolicy(p).ok).toBe(true);
      seen.add(p);
    }
    expect(seen.size).toBe(200);
  });

  it("generates valid, distinct usernames and restaurant ids", () => {
    const o = generateUsername("Spice Garden & Grill!", "owner");
    const k = generateUsername("Spice Garden & Grill!", "kitchen");
    expect(o).toMatch(USERNAME_PATTERN);
    expect(k).toMatch(USERNAME_PATTERN);
    expect(o.startsWith("spicegardengri.owner-")).toBe(true);
    expect(generateRestaurantId()).toMatch(/^rest_[a-z0-9]{10}$/);
  });

  it("falls back to a safe slug for non-latin names", () => {
    expect(generateUsername("मसाला", "owner")).toMatch(USERNAME_PATTERN);
  });

  it("derives a kitchen email that still reaches the owner's inbox", () => {
    expect(deriveKitchenEmail("Owner+x@Gmail.com", "ab12")).toBe("owner+kitchen-ab12@gmail.com");
  });

  it("rejects weak user-chosen passwords", () => {
    expect(checkPasswordPolicy("short1A!").ok).toBe(false);
    expect(checkPasswordPolicy("alllowercaseletters").ok).toBe(false);
    expect(checkPasswordPolicy("GoodPassw0rd").ok).toBe(true);
  });
});
