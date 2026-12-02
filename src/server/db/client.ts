import dns from "node:dns";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { loadEnvConfig } from "@next/env";

dns.setDefaultResultOrder("ipv4first");
loadEnvConfig(process.cwd());

const connectionString = process.env.DATABASE_URL;

if (!connectionString && process.env.NODE_ENV !== "test") {
  console.error(
    "[tablors:db] DATABASE_URL is not set. Set it in .env.local (local) or in the Vercel project environment variables (production).",
  );
}

const url =
  connectionString ?? "postgres://missing-database-url@invalid.invalid:5432/missing";

function needsSsl(value: string): boolean {
  try {
    const host = new URL(value).hostname;
    return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
  } catch {
    return false;
  }
}

const isServerless = Boolean(process.env.VERCEL);

const globalForDb = globalThis as unknown as {
  __tablorsPg?: ReturnType<typeof postgres>;
};

// 0 = no statement timeout (default). Leave DB_STATEMENT_TIMEOUT_MS unset or 0
// in .env.local so slow admin queries are never cancelled.
const statementTimeoutMs = Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 0);

const queryClient =
  globalForDb.__tablorsPg ??
  (globalForDb.__tablorsPg = postgres(url, {
    max: isServerless ? 4 : 10,
    prepare: false, // required for the Supabase transaction pooler (port 6543)
    // Close idle sockets BEFORE the pooler / router / NAT silently drops them.
    idle_timeout: isServerless ? 10 : 20,
    max_lifetime: 60 * (isServerless ? 5 : 10),
    connect_timeout: 60,
    keep_alive: 20,
    ssl: needsSsl(url) ? "require" : false,
    onnotice: () => {},
    ...(statementTimeoutMs > 0
      ? { connection: { statement_timeout: statementTimeoutMs } }
      : {}),
  }));

export const db = drizzle(queryClient);

export type TenantTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function withTenantDb<T>(
  restaurantId: string,
  fn: (tx: TenantTx) => Promise<T>,
): Promise<T> {
  const trimmed = restaurantId.trim();
  if (!trimmed) {
    throw new Error("[tablors:db] withTenantDb requires a non-empty restaurantId");
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.restaurant_id', ${trimmed}, true)`);
    return fn(tx);
  });
}

/**
 * Runs auth bookkeeping (login lookup, session read/write, password reset) with
 * `app.is_super_admin` set for the transaction. If the connection role is subject
 * to the tenant RLS policies (scripts/sql/004), these queries would otherwise
 * silently see zero rows because no tenant is known yet at sign-in time.
 * Never use this for tenant data reads: those must stay scoped to a restaurant.
 */
export async function withAuthDb<T>(fn: (tx: TenantTx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.is_super_admin', 'true', true)`);
    return fn(tx);
  });
}

export async function pingDatabase(): Promise<void> {
  await queryClient`select 1`;
}

/* ---------- connection-loss handling ---------- */

const TRANSIENT_CODES = new Set([
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "57P01", // admin_shutdown
  "57P03", // cannot_connect_now
  "08006", // connection_failure
  "08003", // connection_does_not_exist
]);

export function isTransientDbError(err: unknown): boolean {
  const e = err as {
    code?: string;
    cause?: { code?: string; message?: string };
    message?: string;
  } | null;
  const code = e?.code ?? e?.cause?.code;
  const msg = `${e?.message ?? ""} ${e?.cause?.message ?? ""}`;
  return (
    (code ? TRANSIENT_CODES.has(code) : false) ||
    /timed out|CONNECTION_CLOSED|CONNECTION_ENDED|terminating connection|Connection terminated|write CONNECT_TIMEOUT/i.test(msg)
  );
}

/**
 * Retries read-only work when the connection was dropped (up to `retries` times,
 * with a short back-off). Never use for writes.
 */
export async function withDbRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (!isTransientDbError(err) || attempt >= retries) throw err;
      attempt += 1;
      console.warn(
        `[tablors:db] transient error (retry ${attempt}/${retries}):`,
        (err as Error).message,
      );
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}