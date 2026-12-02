import postgres from "postgres";

const url = process.env.PROBE_URL ?? process.env.DATABASE_URL;
const sql = postgres(url, { max: 8, prepare: false, idle_timeout: 60, connect_timeout: 15, ssl: "require" });

for (let round = 1; round <= 5; round++) {
  const out = await Promise.all(
    Array.from({ length: 10 }, (_, i) => {
      const s = performance.now();
      return Promise.race([
        sql`select pg_sleep(0.05), ${i}::int as i`.then(() => `q${i} ${Math.round(performance.now() - s)}ms`),
        new Promise((res) => setTimeout(() => res(`q${i} HUNG(>8s)`), 8000)),
      ]);
    }),
  );
  console.log(`round ${round}:`, out.join(" | "));
  await new Promise((r) => setTimeout(r, 1500));
}
process.exit(0);