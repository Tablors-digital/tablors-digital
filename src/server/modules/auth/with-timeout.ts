export function withTimeout<T>(p: Promise<T>, ms = 15_000, label = "DB"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export async function timed<T>(label: string, fn: () => Promise<T>, ms = 20_000): Promise<T> {
  const start = Date.now();
  try {
    return await withTimeout(fn(), ms, label);
  } finally {
    console.log(`[perf] ${label} ${Date.now() - start}ms`);
  }
}