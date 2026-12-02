"use client";

import { useActionState, useEffect, useState } from "react";
import { resetKitchenPasswordAction, type KitchenResetState } from "./kitchen-actions";

export default function KitchenAccountCard({ username }: { username: string | null }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<KitchenResetState, FormData>(resetKitchenPasswordAction, null);

  useEffect(() => {
    if (state?.ok) {
      const t = setTimeout(() => setOpen(false), 1800);
      return () => clearTimeout(t);
    }
  }, [state]);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/80 p-5">
      <h3 className="text-sm font-medium text-white">Kitchen Display account</h3>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-zinc-500">Username</div>
          <div className="font-mono text-sm text-zinc-200">{username ?? "—"}</div>
        </div>
        <button
          type="button"
          disabled={!username}
          onClick={() => setOpen(true)}
          className="cursor-pointer rounded-xl border border-[#c8ff00]/30 bg-[#182208] px-4 py-2 text-xs font-medium text-[#c8ff00] transition hover:bg-[#223009] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Reset Kitchen Password
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset Kitchen Password"
        >
          <form
            action={action}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-6"
          >
            <div>
              <h4 className="text-base font-semibold text-white">Reset Kitchen Password</h4>
              <p className="mt-1 text-xs text-zinc-500">
                Account: <span className="font-mono text-zinc-300">{username}</span>. The kitchen display will be signed out.
              </p>
            </div>
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="New password (8+ chars, letter + number)"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2 text-sm text-zinc-100 outline-none focus:border-[#c8ff00]/50"
            />
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2 text-sm text-zinc-100 outline-none focus:border-[#c8ff00]/50"
            />
            {state && (
              <p className={`text-xs ${state.ok ? "text-[#c8ff00]" : "text-red-300"}`} role="status">
                {state.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className="cursor-pointer rounded-xl bg-[#c8ff00] px-4 py-2 text-xs font-semibold text-black disabled:opacity-60"
              >
                {pending ? "Saving…" : "Save password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}