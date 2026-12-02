import postgres from "postgres";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const sql = postgres(process.env.DATABASE_URL!, {
  ssl: "require",
  connect_timeout: 10,
  max: 1,
  prepare: false,
});

const start = Date.now();
sql`select current_user as who, current_setting('statement_timeout') as timeout`
  .then((r) => console.log("OK", r[0], `${Date.now() - start}ms`))
  .catch((e) => console.error("FAIL", e.code, e.message))
  .finally(() => sql.end());
  