"use client";

import { useState } from "react";
import { TablorLogo } from "@/components/brand/tablor-logo";

type Mode = "register" | "join";
type JoinKind = "staff" | "customer";

export default function GetStartedPage() {
  const [mode, setMode] = useState<Mode>("register");
  const [joinKind, setJoinKind] = useState<JoinKind>("staff");

  // Register New Restaurant form state
  const [restaurantName, setRestaurantName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [createdTenant, setCreatedTenant] = useState<{
    restaurantId: string;
    joinCode: string;
  } | null>(null);

  // Join Existing Restaurant form state
  const [restaurantCode, setRestaurantCode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [tableId, setTableId] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setCreatedTenant(null);

    try {
      const res = await fetch("/api/get-started/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ restaurantName, ownerName, email, phone, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error ?? "Could not register restaurant.");
      } else {
        setCreatedTenant({
          restaurantId: data.restaurantId,
          joinCode: data.joinCode,
        });
        setInfoMsg(
          "Restaurant created with empty Owner and Kitchen dashboards. Save your Restaurant ID & Code below.",
        );
      }
    } catch {
      setErrorMsg("Network error while registering restaurant.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      if (joinKind === "staff") {
        const res = await fetch("/api/get-started/join-staff", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            restaurantCodeOrId: restaurantCode,
            inviteCode,
            name: staffName,
            email: staffEmail,
            password: staffPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error ?? "Could not verify restaurant code or invitation.");
        } else {
          setInfoMsg("Joined restaurant with your owner-assigned role. You can now sign in.");
        }
      } else {
        const res = await fetch("/api/get-started/join-customer", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            restaurantCode,
            tableId,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error ?? "Invalid restaurant or table reference.");
        } else if (data.redirectUrl) {
          window.location.href = data.redirectUrl;
        }
      }
    } catch {
      setErrorMsg("Network error while joining restaurant.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--color-surface-0)] px-4 py-8 text-[var(--color-text-primary)]">
      <div className="mx-auto max-w-xl rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-1)] p-6 sm:p-8">
        <TablorLogo size="lg" href="/" priority />
        <h1 className="mt-4 text-2xl">Get Started with TABLORS</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          Multi-tenant restaurant operations with isolated data per restaurant.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-0)] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`rounded py-2 text-sm ${
              mode === "register"
                ? "bg-[var(--color-gold-500)] font-medium text-[#0a0a0a]"
                : "text-[var(--color-text-secondary)]"
            }`}
          >
            a) Register New Restaurant
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("join");
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`rounded py-2 text-sm ${
              mode === "join"
                ? "bg-[var(--color-gold-500)] font-medium text-[#0a0a0a]"
                : "text-[var(--color-text-secondary)]"
            }`}
          >
            b) Join Existing Restaurant
          </button>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mt-4 rounded border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300">
            {infoMsg}
          </div>
        )}

        {createdTenant && (
          <div className="mt-4 rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] p-4 text-sm space-y-1">
            <div>
              <span className="text-[var(--color-text-muted)]">Short Join Code: </span>
              <strong className="font-mono">{createdTenant.joinCode}</strong>
            </div>
            <div>
              <span className="text-[var(--color-text-muted)]">Restaurant ID: </span>
              <strong className="font-mono break-all">{createdTenant.restaurantId}</strong>
            </div>
          </div>
        )}

        {mode === "register" ? (
          <form onSubmit={handleRegisterSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm text-[var(--color-text-secondary)]">
                Restaurant Name
              </label>
              <input
                type="text"
                required
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-[var(--color-text-secondary)]">
                Owner Name
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm text-[var(--color-text-secondary)]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-[var(--color-text-secondary)]">Phone</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm text-[var(--color-text-secondary)]">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-[var(--radius-brand)] bg-[var(--color-gold-500)] px-4 py-2.5 text-sm font-medium text-[#0a0a0a] disabled:opacity-60"
            >
              {submitting ? "Creating Restaurant…" : "Create Restaurant & Owner Account"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4">
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={joinKind === "staff"}
                  onChange={() => setJoinKind("staff")}
                />
                Staff (with Owner Invite)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={joinKind === "customer"}
                  onChange={() => setJoinKind("customer")}
                />
                Customer (Table / Code)
              </label>
            </div>

            <div>
              <label className="block text-sm text-[var(--color-text-secondary)]">
                Restaurant ID or Short Code (e.g. TBL-7K2M9)
              </label>
              <input
                type="text"
                required
                value={restaurantCode}
                onChange={(e) => setRestaurantCode(e.target.value)}
                className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
              />
            </div>

            {joinKind === "staff" ? (
              <>
                <div>
                  <label className="block text-sm text-[var(--color-text-secondary)]">
                    One-Time Invite Code
                  </label>
                  <input
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm text-[var(--color-text-secondary)]">Your Name</label>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm text-[var(--color-text-secondary)]">Email</label>
                    <input
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-[var(--color-text-secondary)]">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-sm text-[var(--color-text-secondary)]">Table ID</label>
                <input
                  type="text"
                  required
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                  className="mt-1 w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-0)] px-3.5 py-2 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-[var(--radius-brand)] bg-[var(--color-gold-500)] px-4 py-2.5 text-sm font-medium text-[#0a0a0a] disabled:opacity-60"
            >
              {submitting ? "Verifying…" : joinKind === "staff" ? "Join Restaurant" : "Open Table Menu"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}