import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { checkPasswordPolicy, isValidEmail } from "@/server/modules/auth/credentials";
import argon2 from "argon2";

/**
 * Creates or updates the platform super admin from env, so no password lives in code:
 *   SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PASSWORD='...' npm run db:seed:admin
 */
async function main() {
  const email = (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD ?? "";
  if (!isValidEmail(email)) throw new Error("Set SUPER_ADMIN_EMAIL to a valid email.");
  const policy = checkPasswordPolicy(password);
  if (!policy.ok) throw new Error(`SUPER_ADMIN_PASSWORD rejected: ${policy.message}`);

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);

  if (existing) {
    await db.update(users).set({ role: "super_admin", passwordHash, active: true, failedAttempts: 0, lockedUntil: null }).where(eq(users.id, existing.id));
    console.log(`Updated super admin ${email}`);
  } else {
    await db.insert(users).values({
      id: `usr_${randomUUID()}`,
      restaurantId: "platform",
      role: "super_admin",
      name: "Platform Admin",
      email,
      passwordHash,
      active: true,
    });
    console.log(`Created super admin ${email}`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
