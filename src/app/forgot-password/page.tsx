"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { TablorLogo } from "@/components/brand/tablor-logo";
import { requestResetAction, type ResetState } from "@/server/modules/auth/reset-actions";

const initial: ResetState = { status: "idle" };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="w-full rounded-[var(--radius-brand)] bg-[var(--color-gold-500)] px-4 py-2.5 text-sm font-medium text-[#0a0a0a] disabled:opacity-60">
      {pending ? "Sending…" : "Send reset link"}
    </button>
  );
}

export default function ForgotPasswordPage() {
  const [state, action] = useActionState(requestResetAction, initial);
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface-0)] px-4 sm:px-6">
      <div className="w-full max-w-sm rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-1)] p-4 sm:p-8">
        <TablorLogo size="lg" href="/" priority />
        <h1 className="mt-4 text-xl text-[var(--color-text-primary)]">Forgot password?</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Enter your owner email or account username (including the Kitchen Display username) and we&apos;ll send a link to the registered email to choose a new password.
        </p>

        <form action={action} className="mt-6 space-y-4">
          <div>
            <label htmlFor="identifier" className="text-sm text-[var(--color-text-secondary)]">Owner Email or Account Username</label>
            <input
              id="identifier"
              name="identifier"
              type="text"
              required
              maxLength={120}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="owner@restaurant.com or kitchen-username"
              className="mt-1.5 w-full rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-0)] px-4 py-2.5 text-sm text-[var(--color-text-primary)] outline-none focus-visible:border-[var(--color-gold-500)]"
            />
          </div>
          {state.status !== "idle" && (
            <p role={state.status === "error" ? "alert" : "status"} className={`text-sm ${state.status === "error" ? "text-[var(--color-danger)]" : "text-[var(--color-text-secondary)]"}`}>
              {state.message}
            </p>
          )}
          <Submit />
          <div className="text-center">
            <Link href="/login" className="text-sm text-[var(--color-text-secondary)] underline-offset-2 hover:underline">Back to sign in</Link>
          </div>
        </form>
      </div>
    </div>
  );
}