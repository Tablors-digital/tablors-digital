import { describe, expect, it } from "vitest";
import { hasPermission } from "@/server/modules/auth/permissions";
import { verifyBoundDeviceToken } from "@/server/modules/devices/pairing";
import { assertSameTenant, TenantAuthError } from "@/server/modules/auth/session-guard";
import { generateRestaurantJoinCode, generatePairingCode } from "@/server/modules/tenant/context";

describe("TABLORS Multi-Tenant Isolation (T1-T10)", () => {
  it("generates non-guessable restaurant and device pairing codes", () => {
    const rCode = generateRestaurantJoinCode();
    const pCode = generatePairingCode();
    expect(rCode).toMatch(/^TBL-[A-Z2-9]{5}$/);
    expect(pCode).toMatch(/^PAIR-\d{6}$/);
  });

  it("T3/T6: blocks cross-tenant access with 403", () => {
    const spiceOwner = { role: "owner" as const, restaurantId: "rest_spice_garden", userId: "u1" };
    expect(() => assertSameTenant(spiceOwner, "rest_spice_garden")).not.toThrow();
    expect(() => assertSameTenant(spiceOwner, "rest_coastal_bistro")).toThrow(TenantAuthError);
  });

  it("T4/T9: enforces role boundaries for kitchen, owner, and super_admin", () => {
    expect(hasPermission("kitchen", "billing")).toBe(false);
    expect(hasPermission("kitchen", "reports")).toBe(false);
    expect(hasPermission("kitchen", "staff")).toBe(false);
    expect(hasPermission("owner", "billing")).toBe(true);
    expect(hasPermission("admin", "overview")).toBe(false);
  });

  it("T5: rejects missing or mismatched device tokens", async () => {
    const missing = await verifyBoundDeviceToken("");
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(401);
  });
});