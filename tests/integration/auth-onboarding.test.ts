/**
 * End-to-end auth + onboarding test against a REAL PostgreSQL database.
 * Skipped unless TEST_DATABASE_URL is set (scratch database only; see persistence.test.ts).
 *
 * Covers: a freshly onboarded tenant (mixed-case usernames) can be found case-insensitively,
 * its passwords are Argon2id and verify, RLS-safe lookups work, settings fall back to the
 * restaurants row, the owner can reset the kitchen password, and the "forgot password" flow
 * for a kitchen username mails the OWNER and changes only the kitchen user's password.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; text: string }[] = [];
vi.mock("@/server/modules/auth/mailer", () => ({
  sendMail: async (m: { to: string; subject: string; text: string }) => {
    sent.push(m);
  },
  appBaseUrl: () => "http://localhost:3000",
}));

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("onboarded tenant: sign-in data, dashboards data, kitchen recovery", () => {
  const tag = Date.now().toString(36);
  const OWNER_USER = `Niharika${tag}`; // mixed case on purpose
  const KITCHEN_USER = `Nkitchen${tag}`;
  const OWNER_PW = "Owner-pass1";
  const KITCHEN_PW = "Kitchen-pass1";
  const OWNER_EMAIL = `owner-${tag}@example.test`;
  let restaurantId = "";
  let mod: {
    onboard: typeof import("@/server/modules/admin/onboarding");
    pw: typeof import("@/server/modules/auth/password");
    reset: typeof import("@/server/modules/auth/password-reset");
    kitchen: typeof import("@/server/modules/owner/kitchen-account");
    settings: typeof import("@/server/modules/demo-store/settings");
    client: typeof import("@/server/db/client");
    schema: typeof import("@/server/db/schema");
    orm: typeof import("drizzle-orm");
  };

  const findUser = (username: string) =>
    mod.client.withAuthDb((tx) =>
      tx
        .select()
        .from(mod.schema.users)
        .where(mod.orm.sql`lower(${mod.schema.users.username}) = ${username.toLowerCase()}`)
        .limit(1),
    );

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    mod = {
      onboard: await import("@/server/modules/admin/onboarding"),
      pw: await import("@/server/modules/auth/password"),
      reset: await import("@/server/modules/auth/password-reset"),
      kitchen: await import("@/server/modules/owner/kitchen-account"),
      settings: await import("@/server/modules/demo-store/settings"),
      client: await import("@/server/db/client"),
      schema: await import("@/server/db/schema"),
      orm: await import("drizzle-orm"),
    };
  });

  afterAll(async () => {
    const { users, sessions, passwordResetTokens, devices, restaurantTables, categories, restaurants } = mod.schema;
    const { eq, inArray } = mod.orm;
    if (restaurantId) {
      await mod.client
        .withAuthDb(async (tx) => {
          const ids = (await tx.select({ id: users.id }).from(users).where(eq(users.restaurantId, restaurantId))).map((u) => u.id);
          if (ids.length) {
            await tx.delete(passwordResetTokens).where(inArray(passwordResetTokens.userId, ids));
            await tx.delete(sessions).where(inArray(sessions.userId, ids));
          }
          await tx.delete(users).where(eq(users.restaurantId, restaurantId));
          await tx.delete(devices).where(eq(devices.restaurantId, restaurantId));
          await tx.delete(restaurantTables).where(eq(restaurantTables.restaurantId, restaurantId));
          await tx.delete(categories).where(eq(categories.restaurantId, restaurantId));
          await tx.delete(restaurants).where(eq(restaurants.id, restaurantId));
        })
        .catch(() => {});
    }
    await mod.client.db.$client.end();
  });

  it("onboards a tenant with Argon2id hashes for BOTH accounts", async () => {
    const res = await mod.onboard.onboardRestaurant(
      {
        restaurantName: `Royal Sea View ${tag}`,
        ownerName: "Niharika",
        email: OWNER_EMAIL,
        phone: "9999999999",
        address: "1 Beach Road",
        city: "Goa",
        tableCount: 2,
        devicesNeeded: 1,
        plan: "starter",
        ownerUsername: OWNER_USER,
        ownerPassword: OWNER_PW,
        kitchenUsername: KITCHEN_USER,
        kitchenPassword: KITCHEN_PW,
      },
      { userId: "test-admin", role: "super_admin" },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    restaurantId = res.credentials.restaurantId;

    for (const [name, pw, role] of [[OWNER_USER, OWNER_PW, "owner"], [KITCHEN_USER, KITCHEN_PW, "kitchen"]] as const) {
      const [u] = await findUser(name);
      expect(u?.role).toBe(role);
      expect(u?.restaurantId).toBe(restaurantId);
      expect(u?.passwordHash?.startsWith("$argon2id$")).toBe(true);
      expect(await mod.pw.verifyPassword(u.passwordHash!, pw)).toBe(true);
      expect(await mod.pw.verifyPassword(u.passwordHash!, "wrong-pass1")).toBe(false);
    }
  });

  it("finds users regardless of the case typed at login", async () => {
    for (const typed of [OWNER_USER, OWNER_USER.toLowerCase(), OWNER_USER.toUpperCase()]) {
      expect((await findUser(typed))[0]?.role).toBe("owner");
    }
  });

  it("settings fall back to the restaurant's own details, not 'Demo Restaurant'", async () => {
    const s = await mod.settings.getSettings(restaurantId);
    expect(s.name).toBe(`Royal Sea View ${tag}`);
    expect(s.email).toBe(OWNER_EMAIL);
    expect(s.phone).toBe("9999999999");
    expect(s.address).toContain("1 Beach Road");
  });

  it("the owner can reset the kitchen password; the old one stops working", async () => {
    const acct = await mod.kitchen.getKitchenAccount(restaurantId);
    expect(acct?.username).toBe(KITCHEN_USER);

    const bad = await mod.kitchen.resetKitchenPassword({ restaurantId, actorUserId: "o", newPassword: "short", confirmPassword: "short" });
    expect(bad.ok).toBe(false);

    const ok = await mod.kitchen.resetKitchenPassword({ restaurantId, actorUserId: "o", newPassword: "Fresh-pass2", confirmPassword: "Fresh-pass2" });
    expect(ok.ok).toBe(true);
    const [k] = await findUser(KITCHEN_USER);
    expect(await mod.pw.verifyPassword(k.passwordHash!, "Fresh-pass2")).toBe(true);
    expect(await mod.pw.verifyPassword(k.passwordHash!, KITCHEN_PW)).toBe(false);
  });

  it("forgot-password with a kitchen username mails the OWNER and updates only the kitchen user", async () => {
    sent.length = 0;
    const r = await mod.reset.requestPasswordReset(KITCHEN_USER, `test-${tag}`);
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(OWNER_EMAIL);

    const token = decodeURIComponent(/token=([^\s&]+)/.exec(sent[0].text)![1]);
    const [ownerBefore] = await findUser(OWNER_USER);
    const done = await mod.reset.completePasswordReset(token, "Recovered-pass3");
    expect(done.ok).toBe(true);

    const [k] = await findUser(KITCHEN_USER);
    const [ownerAfter] = await findUser(OWNER_USER);
    expect(await mod.pw.verifyPassword(k.passwordHash!, "Recovered-pass3")).toBe(true);
    expect(ownerAfter.passwordHash).toBe(ownerBefore.passwordHash); // owner untouched
    expect((await mod.reset.completePasswordReset(token, "Another-pass4")).ok).toBe(false); // single use
  });

  it("forgot-password with the OWNER EMAIL mails the owner a reset link", async () => {
    sent.length = 0;
    const r = await mod.reset.requestPasswordReset(OWNER_EMAIL.toUpperCase(), `test2-${tag}`);
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(OWNER_EMAIL);
  });
});
