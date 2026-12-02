"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { onboardRestaurantAction } from "@/server/modules/admin/actions";
import type { OnboardedCredentials } from "@/server/modules/admin/onboarding";
import { MAX_DEVICES, MAX_TABLES, PLANS } from "@/server/modules/admin/plans";

export type OnboardPrefill = {
  id: string;
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  city: string;
  tableCount: number;
};

function secureInt(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
}

function recommendPassword(prefix = "Tablor"): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#";
  let tail = "";
  for (let i = 0; i < 8; i++) tail += chars[secureInt(chars.length)];
  return `${prefix}_${tail}9!`;
}

const inputCls =
  "w-full rounded-lg border border-zinc-800 bg-black px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition focus:border-[#d7fe3b] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60";
const labelCls = "mb-1.5 block text-xs font-medium text-zinc-400";
const ghostBtn =
  "shrink-0 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-3 text-xs text-zinc-300 transition hover:border-[#d7fe3b]/50 hover:text-[#d7fe3b] disabled:cursor-not-allowed disabled:opacity-50";
const CREDENTIALS_VISIBLE_MS = 5 * 60_000;

export function OnboardForm({
  prefill,
  onPrefillConsumed,
}: {
  prefill: OnboardPrefill | null;
  onPrefillConsumed: () => void;
}) {
  const [created, setCreated] = useState<OnboardedCredentials | null>(null);
  const [resetCount, setResetCount] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!created) return;
    const t = setTimeout(() => setCreated(null), CREDENTIALS_VISIBLE_MS);
    return () => clearTimeout(t);
  }, [created]);

  async function copyValue(key: string, val: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
    } catch {
      setCopiedKey(`${key}:fail`);
    }
    setTimeout(() => setCopiedKey((cur) => (cur?.startsWith(key) ? null : cur)), 1500);
  }

  const copyLabel = (key: string) =>
    copiedKey === key ? "Copied ✓" : copiedKey === `${key}:fail` ? "Copy failed" : "Copy";

  return (
    <div className="space-y-6">
      <OnboardFields
        key={prefill ? `lead-${prefill.id}` : `blank-${resetCount}`}
        prefill={prefill}
        onClearPrefill={() => {
          onPrefillConsumed();
          setResetCount((n) => n + 1);
        }}
        onCreated={(c) => {
          setCreated(c);
          onPrefillConsumed();
          setResetCount((n) => n + 1);
        }}
      />

      {created && (
        <div className="space-y-4 rounded-xl border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-serif text-base font-bold text-[#d7fe3b]">
                ✓ {created.restaurantName} Provisioned
              </div>
              <div className="mt-0.5 text-xs text-zinc-200">
                ID: <span className="font-mono">{created.restaurantId}</span> · Join Code:{" "}
                <span className="font-mono">{created.restaurantCode}</span> · Plan: {created.plan} ·
                Tables: {created.tablesCreated} · Device Slots: {created.devicesProvisioned}
              </div>
              <div className="mt-1 text-[11px] text-zinc-400">
                Passwords are shown once and hidden automatically after 5 minutes.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreated(null)}
              className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 transition hover:border-[#d7fe3b]/50 hover:text-[#d7fe3b]"
            >
              Hide credentials
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                { key: "owner", title: "Owner Login (/owner)", tone: "text-[#d7fe3b]", acct: created.owner },
                { key: "kitchen", title: "Kitchen Login (/kitchen)", tone: "text-sky-300", acct: created.kitchen },
              ] as const
            ).map(({ key, title, tone, acct }) => (
              <div key={key} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                <div className={`text-xs font-semibold uppercase tracking-wider ${tone}`}>{title}</div>
                <div className="font-mono text-xs text-zinc-300">
                  Username: <span className="text-zinc-50">{acct.username}</span>
                </div>
                <div className="font-mono text-xs text-zinc-400">Email: {acct.email}</div>
                <div className="flex items-center justify-between gap-2 pt-1 font-mono text-xs text-zinc-50">
                  <span className="break-all">Password: {acct.password}</span>
                  <button
                    type="button"
                    onClick={() => copyValue(key, acct.password)}
                    className="shrink-0 cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 transition hover:border-[#d7fe3b]/50 hover:text-[#d7fe3b]"
                  >
                    {copyLabel(key)}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function OnboardFields({
  prefill,
  onClearPrefill,
  onCreated,
}: {
  prefill: OnboardPrefill | null;
  onClearPrefill: () => void;
  onCreated: (c: OnboardedCredentials) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ownerPassword, setOwnerPassword] = useState("");
  const [kitchenPassword, setKitchenPassword] = useState("");
  const [showOwnerPw, setShowOwnerPw] = useState(false);
  const [showKitchenPw, setShowKitchenPw] = useState(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);
    formData.set("ownerPassword", ownerPassword);
    formData.set("kitchenPassword", kitchenPassword);

    startTransition(async () => {
      try {
        const res = await onboardRestaurantAction(formData);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        router.refresh();
        onCreated(res.credentials);
      } catch {
        setError("Something went wrong while provisioning. Please try again.");
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-8 rounded-xl border border-zinc-800 bg-zinc-950 p-5 sm:p-8"
    >
      {prefill && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 px-4 py-3 text-xs text-[#d7fe3b]">
          <span>
            Prefilled from demo request: <span className="font-semibold">{prefill.restaurantName}</span>
          </span>
          <button
            type="button"
            onClick={onClearPrefill}
            className="cursor-pointer rounded-lg border border-[#d7fe3b]/35 px-2.5 py-1 font-medium transition hover:bg-[#d7fe3b]/20"
          >
            Clear form
          </button>
        </div>
      )}

      <div>
        <div className="border-b border-zinc-900 pb-4">
          <h2 className="font-serif text-lg font-bold text-zinc-50">1. Restaurant & Subscription Setup</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Provisions the restaurant tenant, default Main Hall & Mains category, tables, and device slots in one atomic transaction.
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelCls} htmlFor="restaurantName">Restaurant name *</label>
            <input
              id="restaurantName"
              name="restaurantName"
              required
              defaultValue={prefill?.restaurantName}
              placeholder="e.g. Bayview Kitchen"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="ownerName">Owner full name *</label>
            <input
              id="ownerName"
              name="ownerName"
              required
              defaultValue={prefill?.ownerName}
              placeholder="e.g. Priya Sharma"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="email">Owner email *</label>
            <input
              id="email"
              name="email"
              type="email"
              required
              defaultValue={prefill?.email}
              placeholder="owner@restaurant.com"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="phone">Phone number</label>
            <input
              id="phone"
              name="phone"
              type="tel"
              defaultValue={prefill?.phone}
              placeholder="+91 98765 43210"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="city">City</label>
            <input
              id="city"
              name="city"
              defaultValue={prefill?.city}
              placeholder="Visakhapatnam"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="plan">Subscription plan *</label>
            <select id="plan" name="plan" defaultValue="starter" className={`cursor-pointer ${inputCls}`}>
              {PLANS.map((p) => (
                <option key={p.id} value={p.id} className="bg-zinc-950 text-zinc-100">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelCls} htmlFor="address">Full street address</label>
            <input
              id="address"
              name="address"
              placeholder="Street, landmark, area"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="tableCount">Tables to create (0–{MAX_TABLES})</label>
            <input
              id="tableCount"
              name="tableCount"
              type="number"
              min={0}
              max={MAX_TABLES}
              defaultValue={Math.min(prefill?.tableCount ?? 0, MAX_TABLES)}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="devicesNeeded">Devices needed (0–{MAX_DEVICES})</label>
            <input
              id="devicesNeeded"
              name="devicesNeeded"
              type="number"
              min={0}
              max={MAX_DEVICES}
              defaultValue={Math.min(prefill?.tableCount ?? 0, MAX_DEVICES)}
              className={inputCls}
            />
          </div>
        </div>
      </div>

      <div>
        <div className="border-b border-zinc-900 pb-4">
          <h2 className="font-serif text-lg font-bold text-zinc-50">2. Owner & Kitchen Login Credentials</h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Set custom passwords or click <span className="text-[#d7fe3b]">Recommend password</span>. Leave usernames blank to auto-generate.
          </p>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {(
            [
              {
                who: "Owner",
                route: "/owner",
                chip: "bg-[#d7fe3b]/15 text-[#d7fe3b]",
                prefix: "Owner",
                pw: ownerPassword,
                setPw: setOwnerPassword,
                show: showOwnerPw,
                setShow: setShowOwnerPw,
              },
              {
                who: "Kitchen",
                route: "/kitchen",
                chip: "bg-sky-400/10 text-sky-300",
                prefix: "Kitchen",
                pw: kitchenPassword,
                setPw: setKitchenPassword,
                show: showKitchenPw,
                setShow: setShowKitchenPw,
              },
            ] as const
          ).map((c) => {
            const lower = c.who.toLowerCase();
            return (
              <div key={c.who} className="space-y-4 rounded-xl border border-zinc-800/80 bg-black/60 p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-100">
                    {c.who === "Owner" ? "Owner Dashboard Account" : "Kitchen Display Account"}
                  </span>
                  <span className={`rounded-md px-2 py-0.5 font-mono text-[11px] ${c.chip}`}>{c.route}</span>
                </div>

                <div>
                  <label className={labelCls} htmlFor={`${lower}Username`}>{c.who} username (optional)</label>
                  <input
                    id={`${lower}Username`}
                    name={`${lower}Username`}
                    placeholder="auto-generated if blank"
                    className={inputCls}
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-400" htmlFor={`${lower}Password`}>
                      {c.who} password *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        c.setPw(recommendPassword(c.prefix));
                        c.setShow(true);
                      }}
                      className="cursor-pointer text-xs font-medium text-[#d7fe3b] transition hover:opacity-80"
                    >
                      Recommend password
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      id={`${lower}Password`}
                      type={c.show ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={c.pw}
                      onChange={(e) => c.setPw(e.target.value)}
                      placeholder="Min 8 chars, letter + number"
                      className={inputCls}
                    />
                    <button type="button" onClick={() => c.setShow((s) => !s)} className={ghostBtn}>
                      {c.show ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="flex items-center justify-end border-t border-zinc-900 pt-5">
        <button
          type="submit"
          disabled={isPending}
          className="cursor-pointer rounded-lg bg-[#d7fe3b] px-5 py-2.5 text-sm font-semibold text-black shadow-[0_0_20px_rgba(215,254,59,0.22)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Provisioning tenant & credentials..." : "Create Restaurant, Owner & Kitchen"}
        </button>
      </div>
    </form>
  );
}