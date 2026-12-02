/** Races a read query against a timeout and retries once. Reads only — never wrap writes. */
export async function failFast<T>(fn: () => Promise<T>, ms = 12000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("db stall")), ms);
        }),
      ]);
    } catch (e) {
      const stalled = (e as Error).message === "db stall";
      if (!stalled || attempt >= 2) {
        throw stalled ? new Error(`query stalled after ${attempt} tries`) : e;
      }
      console.warn(`[db] query stalled > ${ms}ms, retrying`);
    } finally {
      clearTimeout(timer);
    }
  }
}