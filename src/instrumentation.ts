// Runs once when the Next.js server starts. Opens the DB pool right away so the
// first page request doesn't pay the connect (TLS + pooler) cost, and so a bad
// DATABASE_URL is reported in the terminal immediately instead of as a hung page.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { pingDatabase } = await import("@/server/db/client");
  const t = Date.now();
  try {
    await pingDatabase();
    console.log(`[tablors:db] connected in ${Date.now() - t}ms`);
  } catch (e) {
    console.error(
      `[tablors:db] could NOT connect after ${Date.now() - t}ms:`,
      (e as Error).message,
      "- check DATABASE_URL (use the Supabase *pooler* host, port 6543) and your network.",
    );
  }
}
