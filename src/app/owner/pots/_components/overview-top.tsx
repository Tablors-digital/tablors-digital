import Link from "next/link";
import type { ReactNode } from "react";
import { Check, ChevronRight, Receipt, type LucideIcon } from "lucide-react";

/* Compact top section for /owner/pots. Additive: nothing in premium.tsx is changed or removed. */

type Accent = "gold" | "green" | "blue" | "neutral";
const ACCENT: Record<Accent, { text: string; rgb: string }> = {
  gold: { text: "var(--color-gold-500)", rgb: "212,175,55" },
  green: { text: "var(--color-radium-500)", rgb: "57,255,106" },
  blue: { text: "var(--color-info)", rgb: "79,180,255" },
  neutral: { text: "#d4d4d8", rgb: "161,161,170" },
};

/** One-row page header: title + plain sentence on the left, controls on the right. */
export function PotsHeader({ reconciled, children }: { reconciled: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-zinc-50 sm:text-3xl">Business Pots</h1>
        {reconciled ? (
          <p className="mt-1.5 inline-flex items-center gap-1 text-xs" style={{ color: "var(--color-radium-500)" }} title="Pots + not-yet-in-a-pot = money you have">
            <Check className="h-3.5 w-3.5" aria-hidden />Ledger matches
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** Four numbers in one panel, separated by hairlines instead of four separate cards. */
export function StatStrip({ children }: { children: ReactNode }) {
  return (
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-zinc-800/80 bg-zinc-800/60 lg:grid-cols-4">
      {children}
    </section>
  );
}

export function Stat({ label, value, icon: Icon, accent = "neutral", note, action, formAction }: { label: string; value: string; icon: LucideIcon; accent?: Accent; note?: ReactNode; action?: { href: string; label: string }; formAction?: { run: () => Promise<void>; label: string } }) {
  const a = ACCENT[accent];
  return (
    <div className="flex flex-col bg-zinc-950 p-4 sm:p-5">
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
        <span className="grid h-6 w-6 place-items-center rounded-lg border" style={{ color: a.text, borderColor: `rgba(${a.rgb},0.35)`, background: `rgba(${a.rgb},0.10)` }}>
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        {label}
      </div>
      <p className="mt-2 text-[24px] font-extrabold leading-none tracking-tight tabular-nums text-zinc-50">{value}</p>
      {note ? <div className="mt-1.5 text-xs text-zinc-500">{note}</div> : null}
      {action || formAction ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {formAction ? (
            <form action={formAction.run}>
              <button type="submit" className="inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90" style={{ background: "var(--color-gold-500)" }}>
                {formAction.label}
              </button>
            </form>
          ) : null}
          {action ? (
            <Link href={action.href} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[rgba(212,175,55,0.12)]"
              style={{ color: "var(--color-gold-500)", borderColor: "rgba(212,175,55,0.45)" }}>
              {action.label}<ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Slim GST reminder (replaces the large sand-timer card on this page). Links to the GST pot. */
export function GstStrip({ startMs, endMs, nowMs, period }: { startMs: number; endMs: number; nowMs: number; period: string }) {
  const total = Math.max(1, endMs - startMs);
  const left = Math.max(0, endMs - nowMs);
  const pct = Math.min(100, Math.max(0, Math.round(((nowMs - startMs) / total) * 100)));
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const c = d < 5 ? "var(--color-warning)" : "var(--color-radium-500)";
  return (
    <Link href="/owner/pots/gst" className="pots-card-hover group flex items-center gap-3 rounded-xl border border-zinc-800/80 bg-black/30 px-4 py-2.5 hover:border-zinc-600">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-zinc-800 bg-black/40" style={{ color: "var(--color-gold-500)" }}><Receipt className="h-4 w-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-zinc-100">GST filing in <span style={{ color: c }}>{d}d {h}h</span></span>
        <span className="block truncate text-xs text-zinc-500">GSTR-3B for {period} · due on the 20th (indicative)</span>
      </span>
      <span className="hidden h-1.5 w-32 overflow-hidden rounded-full bg-zinc-800/80 sm:block" role="progressbar" aria-label="Time passed in this filing period" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: c, boxShadow: `0 0 10px ${c}` }} />
      </span>
      <span className="hidden w-9 text-right text-xs tabular-nums text-zinc-500 sm:block">{pct}%</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600 transition-colors group-hover:text-zinc-300" aria-hidden />
    </Link>
  );
}

/**
 * Range control for the overview: one "30D" pill (the default) or a custom From/To date.
 * Plain GET form, so it works without client JS. Dates are interpreted as IST days by the server.
 */
export function DateRangeFilter({ action, customActive, from, to, maxDate, activeLabel, error }: {
  action: string; customActive: boolean; from?: string; to?: string; maxDate: string; activeLabel?: string; error?: string;
}) {
  const field = "rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 outline-none [color-scheme:dark] focus:border-[var(--color-gold-500)]";
  return (
    <div className="flex flex-col items-end gap-1.5">
      <form method="get" action={action} className="flex flex-wrap items-center justify-end gap-2 text-xs text-zinc-500">
        <span>Trends for</span>
        <span className="inline-flex rounded-xl border border-zinc-800 bg-black/40 p-0.5">
          <Link href={action} scroll={false} aria-current={!customActive ? "true" : undefined}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${!customActive ? "text-black" : "text-zinc-400 hover:text-zinc-100"}`}
            style={!customActive ? { background: "var(--color-gold-500)" } : undefined}>30D</Link>
        </span>
        <span>or</span>
        <label htmlFor="pots-from" className="sr-only">From date</label>
        <input id="pots-from" type="date" name="from" required max={maxDate} defaultValue={from} className={field} />
        <span>to</span>
        <label htmlFor="pots-to" className="sr-only">To date</label>
        <input id="pots-to" type="date" name="to" required max={maxDate} defaultValue={to} className={field} />
        <button type="submit" className="rounded-lg border px-3 py-1 text-xs font-semibold transition-colors hover:bg-[rgba(212,175,55,0.12)]"
          style={{ color: "var(--color-gold-500)", borderColor: "rgba(212,175,55,0.45)" }}>Show</button>
      </form>
      {customActive && activeLabel ? <p className="text-[11px] text-zinc-400">Showing {activeLabel}</p> : null}
      {error ? <p role="alert" className="text-[11px] text-red-400">{error}</p> : null}
    </div>
  );
}