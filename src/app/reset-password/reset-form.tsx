"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { completeResetAction, type ResetState } from "@/server/modules/auth/reset-actions";

const initial: ResetState = { status: "idle" };
const field = "mt-1.5 w-full rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-0)] px-4 py-2.5 text-sm text-[var(--color-text-primary)] outline-none focus-visible:border-[var(--color-gold-500)]";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="w-full rounded-[var(--radius-brand)] bg-[var(--color-gold-500)] px-4 py-2.5 text-sm font-medium text-[#0a0a0a] disabled:opacity-60">
      {pending ? "Saving…" : "Save new password"}
    </button>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(completeResetAction, initial);

  if (state.status === "ok") {
    return (
      <div className="mt-4 space-y-3 text-sm">
        <p role="status" className="text-[var(--color-text-secondary)]">{state.message}</p>
        <Link href="/login" className="inline-block rounded-[var(--radius-brand)] bg-[var(--color-gold-500)] px-4 py-2.5 font-medium text-[#0a0a0a]">Go to sign in</Link>
      </div>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      <div>
        <label htmlFor="password" className="text-sm text-[var(--color-text-secondary)]">New password</label>
        <input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" className={field} />
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">At least 10 characters, mixing three of: lowercase, uppercase, numbers, symbols.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="text-sm text-[var(--color-text-secondary)]">Confirm password</label>
        <input id="confirm" name="confirm" type="password" required minLength={10} autoComplete="new-password" className={field} />
      </div>
      {state.status === "error" && <p role="alert" className="text-sm text-[var(--color-danger)]">{state.message}</p>}
      <Submit />
    </form>
  );
}
