"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import {
  resetPotsPin,
  verifyPotsPin,
  type PotsPinState,
} from "@/server/modules/auth/pots-pin-actions";

const initialState: PotsPinState = { status: "idle" };

export function PotsPinForm() {
  const [mode, setMode] = useState<"verify" | "reset">("verify");
  const [verifyState, verifyAction, isVerifying] = useActionState(verifyPotsPin, initialState);
  const [resetState, resetAction, isResetting] = useActionState(resetPotsPin, initialState);

  const [showPin, setShowPin] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);

  return (
    <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-zinc-900 p-2 text-[#d7fe3b]">
          {mode === "verify" ? <Lock className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />}
        </div>
        <div>
          <h1 className="text-lg font-semibold text-zinc-100">
            {mode === "verify"
              ? "Financial pots \u2014 PIN required"
              : "Set new Financial pots PIN"}
          </h1>
          <p className="text-xs text-zinc-400">
            {mode === "verify"
              ? "Enter your security PIN to view and allocate pots."
              : "Confirm your login password to set a 4\u20136 digit PIN."}
          </p>
        </div>
      </div>

      {mode === "verify" ? (
        <form action={verifyAction} className="mt-6 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="pots-pin"
                className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
              >
                PIN
              </label>
              <button
                type="button"
                onClick={() => setMode("reset")}
                className="cursor-pointer text-xs font-medium text-[#d7fe3b] transition hover:opacity-80"
              >
                Forgot / Reset PIN?
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="pots-pin"
                name="pin"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                required
                maxLength={6}
                className="w-full rounded-lg border border-zinc-800 bg-black px-3 py-2 text-sm tracking-widest text-zinc-100 outline-none focus:border-[#d7fe3b]"
                placeholder={"\u2022\u2022\u2022\u2022"}
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="shrink-0 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition-colors hover:text-zinc-200"
                aria-label={showPin ? "Hide PIN" : "Show PIN"}
              >
                {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {verifyState.status === "error" && (
            <p role="alert" className="text-xs text-red-400">
              {verifyState.message}
            </p>
          )}

          <div className="flex items-center gap-3 pt-2">
            <Link
              href="/owner"
              className="flex-1 rounded-lg border border-zinc-800 px-4 py-2 text-center text-sm text-zinc-300 transition-colors hover:border-zinc-700"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={isVerifying}
              className="flex-1 cursor-pointer rounded-lg bg-[#d7fe3b] px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isVerifying ? "Verifying\u2026" : "Verify"}
            </button>
          </div>
        </form>
      ) : (
        <form action={resetAction} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="pots-account-password"
              className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
            >
              Owner login password
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="pots-account-password"
                name="accountPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                autoFocus
                required
                className="w-full rounded-lg border border-zinc-800 bg-black px-3 py-2 text-sm text-zinc-100 outline-none focus:border-[#d7fe3b]"
                placeholder="Enter your login password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="shrink-0 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition-colors hover:text-zinc-200"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="pots-new-pin"
                className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
              >
                New PIN (4{"\u2013"}6 digits)
              </label>
              <button
                type="button"
                onClick={() => setShowNewPin((v) => !v)}
                className="cursor-pointer text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                {showNewPin ? "Hide digits" : "Show digits"}
              </button>
            </div>
            <input
              id="pots-new-pin"
              name="newPin"
              type={showNewPin ? "text" : "password"}
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              required
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-black px-3 py-2 text-sm tracking-widest text-zinc-100 outline-none focus:border-[#d7fe3b]"
              placeholder={"\u2022\u2022\u2022\u2022"}
            />
          </div>

          <div>
            <label
              htmlFor="pots-confirm-pin"
              className="block text-xs font-medium uppercase tracking-wider text-zinc-400"
            >
              Confirm new PIN
            </label>
            <input
              id="pots-confirm-pin"
              name="confirmPin"
              type={showNewPin ? "text" : "password"}
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              required
              className="mt-1.5 w-full rounded-lg border border-zinc-800 bg-black px-3 py-2 text-sm tracking-widest text-zinc-100 outline-none focus:border-[#d7fe3b]"
              placeholder={"\u2022\u2022\u2022\u2022"}
            />
          </div>

          {resetState.status === "error" && (
            <p role="alert" className="text-xs text-red-400">
              {resetState.message}
            </p>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMode("verify")}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-300 transition-colors hover:border-zinc-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            <button
              type="submit"
              disabled={isResetting}
              className="flex-1 cursor-pointer rounded-lg bg-[#d7fe3b] px-4 py-2 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isResetting ? "Saving\u2026" : "Save & Unlock"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}