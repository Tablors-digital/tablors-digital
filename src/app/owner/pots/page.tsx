import Link from "next/link";
import {
  Activity, Banknote, Box, Coins, Landmark, Package, Percent, PiggyBank, Receipt, RefreshCw, SlidersHorizontal,
  ShieldCheck, Truck, TriangleAlert, Users, Wallet, Wrench, ListChecks, FileText, type LucideIcon,
} from "lucide-react";
import { getOwnerPotsRuntime } from "@/server/modules/pots/owner-runtime";
import { AddPot, PotMenu } from "@/components/pots/pot-menu";
import { restorePotAction } from "@/server/modules/pots/pot-actions";
import { archiveBlockReason } from "@/server/modules/pots/archive-policy";
import { formatINR } from "@/server/modules/pots/money";
import { STATUS_LABEL } from "@/server/modules/pots/views";
import { buildOverviewAnalytics, parseCustomRange, type Direction } from "@/server/modules/pots/analytics";
import { AreaChart, DonutChart } from "@/components/pots/charts";
import { LiquidGlassPot } from "@/components/pots/LiquidGlassPot";
import { gstCycle, growthDirection } from "@/components/pots/cycles";
import { TONE, fmtRange, potColour } from "@/components/pots/tones";
import { sweepUnallocatedAction } from "@/server/modules/pots/allocation-actions";
import { HistoryNotice, Panel, ProgressBar, QuickAction, TrendBadge, TrendCaption } from "./_components/premium";
import { DateRangeFilter, GstStrip, PotsHeader, Stat, StatStrip } from "./_components/overview-top";
import { Notice } from "./_components/ui";

export const dynamic = "force-dynamic";

const currentTimestamp = () => Date.now();

const ICON: Record<string, LucideIcon> = {
  GST: Receipt, SALARY: Users, INVENTORY: Package, MAINTENANCE: Wrench,
  SUBSCRIPTIONS: RefreshCw, SERVICE_CHARGES: Percent, OWNER_PROFIT: Wallet,
};
const STATUS_TONE = { NO_RULE: "#9ca3af", COLLECTING: "var(--color-radium-500)", TARGET_MET: "var(--color-info)" } as const;
function sweepMessage(code?: string): string | undefined {
  if (!code?.startsWith("sweep")) return undefined;
  if (code.startsWith("sweep-ok:")) return `Done. ${formatINR(Number(code.slice(9)) || 0)} moved into your pots.`;
  const m: Record<string, string> = {
    "sweep-nothing": "error:Nothing left to move.",
    "sweep-no-split": "error:Save your split first, then move the leftover.",
    "sweep-forbidden": "error:Only the owner can do this.",
    "sweep-pin": "error:Enter your Pots PIN again, then retry.",
    "sweep-failed": "error:Could not move the money. Nothing was changed.",
  };
  return m[code];
}
const DIR_WORD: Record<Direction, string> = { up: "Balance increasing", down: "Balance decreasing", flat: "Balance unchanged", none: "No history yet" };

export default async function FinancialPotsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; notice?: string }> }) {
  const { from, to, notice } = await searchParams;
  const custom = parseCustomRange(from, to);
  const range = custom?.ok ? custom.range : "30d";
  const rt = await getOwnerPotsRuntime();
  const B = rt.restaurantId;
  const o = buildOverviewAnalytics(rt, range);
  const { dash } = o;
  const t = dash.totals;
  const todayDelta = o.todayVsYesterday;

  const slices = o.donut.slices.map((s, i) => ({ key: s.key, label: s.label, value: s.value, percent: s.percent, colour: potColour(s.key, i), href: s.slug ? `/owner/pots/${s.slug}` : undefined }));
  const coll = o.collection;
  const collPoints = coll.buckets.map((b) => ({ t: b.t0, v: b.v }));
  const collTone = coll.pct === null ? "gold" : coll.pct > 0 ? "up" : coll.pct < 0 ? "down" : "flat";
  const gst = rt.pots.find((p) => p.type === "GST");
  const salary = rt.pots.find((p) => p.type === "SALARY");
  const nowMs = currentTimestamp();
  const gc = gstCycle(nowMs);
  const maxDate = new Date(nowMs + 330 * 60_000).toISOString().slice(0, 10); // today in IST

  const splitSaved = Object.keys(rt.allocation.split.bps).length > 0;
  const allocPct = t.totalSettledBalance > 0 ? Math.round((t.allocatedToPots * 1000) / t.totalSettledBalance) / 10 : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header: title, plain sentence, and the range filter with a label so it is clear what it controls */}
      <PotsHeader reconciled={dash.reconciliation.ok}>
        <DateRangeFilter action="/owner/pots" customActive={!!custom?.ok} from={from} to={to} maxDate={maxDate}
          activeLabel={custom?.ok ? fmtRange(custom.range.from, custom.range.to) : undefined}
          error={custom && !custom.ok ? custom.error : undefined} />
      </PotsHeader>

      <Notice code={sweepMessage(notice) ?? notice} />

      {!dash.reconciliation.ok && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-900/60 bg-red-950/20 px-4 py-2.5 text-xs text-red-300">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Reconciliation mismatch — review the ledger before trusting these figures.
        </div>
      )}

      {/* Four numbers, one panel, plain language */}
      <StatStrip>
        <Stat label="Money you have" value={formatINR(t.totalSettledBalance)} icon={Landmark} accent="gold" note="Pots + not yet in a pot" />
        <Stat label="Collected today" value={formatINR(t.collectedToday)} icon={Banknote} accent="green"
          note={todayDelta.pct !== null
            ? <span><TrendBadge direction={todayDelta.pct > 0 ? "up" : todayDelta.pct < 0 ? "down" : "flat"} pct={todayDelta.pct} compact /> <span className="text-zinc-600">vs yesterday</span></span>
            : t.collectedToday === 0 ? "No sales yet today" : undefined} />
        <Stat label="Set aside in pots" value={formatINR(t.allocatedToPots)} icon={PiggyBank} accent="blue"
          note={allocPct !== null ? `${allocPct}% of your money` : "Nothing settled yet"} />
        <Stat label="Not in a pot yet" value={formatINR(t.unallocated)} icon={Coins} accent="neutral"
          note={t.unallocated <= 0
            ? "Everything is in a pot"
            : splitSaved
              ? "Left over from before your split. Move it into your pots with one click."
              : <>New sales follow the configured split; any remainder goes to the active profit pot or stays unallocated.</>}
          action={t.unallocated > 0 || !splitSaved
            ? { href: "/owner/pots/allocation", label: splitSaved ? "Edit split" : "Set your split" }
            : undefined}
          formAction={splitSaved && t.unallocated > 0 ? { run: sweepUnallocatedAction, label: "Move to pots" } : undefined} />
      </StatStrip>

      {/* Slim GST reminder */}
      <GstStrip startMs={gc.startMs} endMs={gc.endMs} nowMs={nowMs} period={gc.period} />

      {/* Donut + collection trend */}
      <div className="grid gap-4 lg:grid-cols-5 sm:gap-5">
        <Panel title="Pot allocation" subtitle="Where settled money sits right now" className="lg:col-span-2"><DonutChart slices={slices} total={o.donut.total} /></Panel>
        <Panel title="Collection trend" className="lg:col-span-3"
          subtitle={coll.hasData ? `Net sales per ${coll.granularity} · ${fmtRange(coll.from, coll.to)}` : "Net sales (payments minus refunds)"}
          action={coll.hasData ? (
            <div className="text-right">
              <p className="text-lg font-extrabold tabular-nums text-zinc-50">{formatINR(coll.total)}</p>
              <div className="mt-0.5 flex items-center justify-end gap-2 text-[11px] text-zinc-500">
                {coll.pct !== null ? <TrendBadge direction={coll.pct > 0 ? "up" : coll.pct < 0 ? "down" : "flat"} pct={coll.pct} compact /> : null}
                <span>{coll.pct !== null && coll.previousTotal !== null ? `vs ${formatINR(coll.previousTotal)} before` : coll.pctNote}</span>
              </div>
            </div>
          ) : undefined}>
          <AreaChart points={collPoints} tone={collTone} mode={coll.granularity} valueLabel="Net sales" height={250}
            emptyTitle="No collections to chart yet" emptyHint="Record a payment and this graph updates immediately. A trend needs at least two time buckets of sales." />
        </Panel>
      </div>

      {/* Pot cards: liquid-filled glass jars */}
      <div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-sm font-semibold tracking-wide text-zinc-100">Pot balances</h2><p className="text-xs text-zinc-500">Liquid level = remaining balance vs the pot&apos;s monthly target · hover a jar for the breakdown</p></div>
          <AddPot />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {o.cards.map((c, i) => {
            const Icon = ICON[c.pot.type] ?? Box;
            const tr = c.trend;
            const dir = growthDirection(tr.direction);
            const tone = TONE[dir];
            const rgb = dir === "up" ? "57,255,106" : dir === "down" ? "255,92,92" : "161,161,170";
            return (
              <div key={c.pot.id} className="pots-panel pots-card-hover pots-rise group relative block overflow-hidden rounded-2xl border border-zinc-800/80 p-4 hover:border-zinc-600 sm:p-5"
                style={{ ["--pots-glow" as string]: `rgba(${rgb},0.30)`, animationDelay: `${i * 40}ms` }}>
                <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full blur-2xl" style={{ background: `rgba(${rgb},0.12)` }} />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-black/40" style={{ color: potColour(c.pot.type === "CUSTOM" ? c.pot.id : c.pot.type, i) }}><Icon className="h-[18px] w-[18px]" /></span>
                    <p className="text-sm font-semibold text-zinc-100">{c.pot.name}</p>
                  </div>
                  <div className="flex items-center gap-1"><TrendBadge direction={tr.direction} pct={tr.pct} note={tr.pctNote} compact /><PotMenu id={c.pot.id} name={c.pot.name} type={c.pot.type} balance={c.balance} hasLegacyRules={archiveBlockReason(c.pot.id, 0, [], [], rt.registry.forBusiness(B)) !== null} key={c.pot.name} /></div>
                </div>
                <p className="relative mt-2 text-[11px]" style={{ color: tone }}>{DIR_WORD[tr.direction]}{tr.direction !== "none" && tr.direction !== "flat" ? ` · ${tr.change > 0 ? "+" : ""}${formatINR(tr.change)}` : ""}</p>
                <Link href={`/owner/pots/${encodeURIComponent(c.pot.id)}`} className="relative mt-3 block" aria-label={`View ${c.pot.name} pot`}>
                  <LiquidGlassPot
                    name={c.pot.name}
                    accentColour={potColour(c.pot.type === "CUSTOM" ? c.pot.id : c.pot.type, i)}
                    availablePaise={c.balance}
                    limitPaise={c.targetPaise}
                    shareBasisPaise={t.allocatedToPots}
                    recentDelta={tr.direction === "none" ? null : { paise: tr.change, label: "Change in range" }}
                    size="md"
                  />
                </Link>
                <div className="relative mt-2 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>{fmtRange(tr.from, tr.to)}</span><TrendCaption t={tr} />
                </div>
                {c.targetPaise !== undefined ? (
                  <div className="relative mt-3 space-y-1.5 border-t border-zinc-800/80 pt-3">
                    <div className="flex justify-between text-[11px] text-zinc-400"><span>Monthly target {formatINR(c.targetPaise)}</span><span className="tabular-nums text-zinc-200">{c.progressPercent ?? 0}%</span></div>
                    <ProgressBar pct={c.progressPercent ?? 0} tone="gold" />
                  </div>
                ) : null}
                <span className="relative mt-3 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium" style={{ color: STATUS_TONE[c.status], borderColor: `color-mix(in srgb, ${STATUS_TONE[c.status]} 35%, transparent)`, background: `color-mix(in srgb, ${STATUS_TONE[c.status]} 8%, transparent)` }}>{STATUS_LABEL[c.status]}</span>
              </div>
            );
          })}
        </div>
      </div>

      {rt.archivedPots?.length ? <details className="rounded-xl border border-zinc-800 p-4">
        <summary className="cursor-pointer text-sm text-zinc-400">Deleted pots ({rt.archivedPots.length})</summary>
        <ul className="mt-3 space-y-2">{rt.archivedPots.map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Link className="text-zinc-300 underline" href={`/owner/pots/${encodeURIComponent(p.id)}`}>{p.name} · history</Link>
          <form action={restorePotAction}><input type="hidden" name="potId" value={p.id} /><button className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-green-300">Restore</button></form>
        </li>)}</ul>
      </details> : null}

      {/* Quick actions + alerts */}
      <div className="grid gap-4 lg:grid-cols-3 sm:gap-5">
        <Panel title="Quick actions" subtitle="Jump straight to the work" className="lg:col-span-2">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <QuickAction href="/owner/pots/allocation" icon={SlidersHorizontal} title="Allocation" desc="Set how sales are split" accent="gold" />
            <QuickAction href="/owner/pots/gst" icon={Receipt} title="GST reserve" desc={gst ? `${formatINR(rt.ledger.potBalance(B, gst.id))} reserved` : "Tax reserve"} accent="gold" />
            <QuickAction href="/owner/pots/salary" icon={Users} title="Run payroll" desc={salary ? "Draft, approve and pay salaries" : "Salaries"} accent="green" />
            <QuickAction href="/owner/pots/suppliers" icon={Truck} title="Pay a supplier" desc="Invoice-based payouts" accent="blue" />
            <QuickAction href="/owner/pots/approvals" icon={ShieldCheck} title="Approvals" desc="Review payouts waiting for you" badge={o.pendingApprovals} accent="green" />
            <QuickAction href="/owner/pots/transactions" icon={ListChecks} title="Transactions" desc="Every ledger movement" accent="neutral" />
            <QuickAction href="/owner/pots/reports" icon={FileText} title="Reports" desc="Sales, pot movement, audit" accent="neutral" />
            <QuickAction href="/owner/pots/profit" icon={Wallet} title="Owner profit" desc="Withdraw with approval" accent="gold" />
          </div>
        </Panel>
        <Panel title="Recent alerts" subtitle="Reconciliation and rule notices">
          {dash.alerts.length === 0 && dash.exceptions.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center"><Activity className="h-6 w-6 text-zinc-700" /><p className="text-xs text-zinc-500">No alerts. Everything is reconciled.</p></div>
          ) : (
            <ul className="space-y-2 text-xs text-zinc-400">
              {dash.exceptions.map((e, i) => <li key={`x${i}`} className="rounded-lg border border-amber-900/40 bg-amber-950/10 px-3 py-2 text-amber-400">Reconciliation: {e.code} — {e.detail}</li>)}
              {dash.alerts.map((a, i) => <li key={`a${i}`} className="rounded-lg border border-zinc-800 px-3 py-2">{a.message}</li>)}
            </ul>
          )}
        </Panel>
      </div>

      <HistoryNotice note={o.history} />
    </div>
  );
}