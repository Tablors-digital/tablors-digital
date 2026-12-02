"use client";

import { useEffect, useState } from "react";

/**
 * Shown when a database call fails while rendering /admin (dropped connection,
 * pooler restart, network blip). Retries automatically a few times, then lets
 * the user retry by hand, instead of leaving a dead "reload" screen.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [tries, setTries] = useState(0);

  useEffect(() => {
    console.error("[admin] render failed:", error);
    if (tries >= 3) return;
    const t = setTimeout(() => {
      setTries((n) => n + 1);
      reset();
    }, 1500 * (tries + 1));
    return () => clearTimeout(t);
  }, [error, reset, tries]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-medium">Reconnecting to the database…</h1>
      <p className="max-w-sm text-sm opacity-70">
        {tries < 3
          ? "The connection dropped. Retrying automatically."
          : "Still can't reach the database. Check your internet / DATABASE_URL, then retry."}
      </p>
      <button
        type="button"
        onClick={() => {
          setTries(0);
          reset();
        }}
        className="rounded border px-4 py-2 text-sm"
      >
        Retry now
      </button>
    </div>
  );
}
