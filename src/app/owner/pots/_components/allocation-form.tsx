"use client";

import { useState, type CSSProperties } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, Check, Lock, RotateCcw } from "lucide-react";
import { saveAllocationAction } from "@/server/modules/pots/allocation-actions";
import { potColour } from "@/components/pots/tones";

type Row = { id: string; name: string; type: string; pct: number };
const bps = (value: string | number) => Math.round(Number(value === "." ? 0 : value || 0) * 100);
const pct = (value: number) => (value / 100).toFixed(2).replace(/\.?0+$/, "");
const initialValues = (rows: Row[]) => Object.fromEntries(rows.map((r) => [r.id, String(r.pct)]));

function FormButtons({ valid, dirty, reset }: { valid: boolean; dirty: boolean; reset: () => void }) {
  const { pending } = useFormStatus();
  return (
    <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
      <button type="button" onClick={reset} disabled={!dirty || pending}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
        <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
      </button>
      <button type="submit" disabled={!valid || pending}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#d7fe3b] px-5 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-[#e5ff75] disabled:cursor-not-allowed disabled:opacity-40">
        <Check className="h-4 w-4" aria-hidden="true" /> {pending ? "Saving…" : "Save allocation"}
      </button>
    </div>
  );
}

export function AllocationForm({ rows, profitName, hasProfit = true }: {
  rows: Row[]; profitName: string; hasProfit?: boolean;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(() => initialValues(rows));
  const total = rows.reduce((sum, r) => sum + bps(draft[r.id] ?? r.pct), 0);
  const valid = total <= 10000 && rows.every((r) => {
    const value = bps(draft[r.id] ?? r.pct);
    return Number.isInteger(value) && value >= 0 && value <= 10000;
  });
  const remainder = Math.max(0, 10000 - total);
  const remainderColour = potColour(hasProfit ? "OWNER_PROFIT" : "UNALLOCATED");
  const dirty = rows.some((r) => bps(draft[r.id] ?? r.pct) !== bps(r.pct));

  function setOne(id: string, raw: string) {
    // Keep intermediate text like "28." so decimal entry does not jump.
    if (/^\d{0,3}(\.\d{0,2})?$/.test(raw)) setDraft((old) => ({ ...old, [id]: raw }));
  }

  const segments = [
    ...rows.map((r, i) => ({ key: r.id, name: r.name, value: bps(draft[r.id] ?? r.pct),
      colour: potColour(r.type === "CUSTOM" ? r.id : r.type, i) })),
    { key: "remainder", name: profitName, value: remainder, colour: remainderColour },
  ];

  return (
    <form action={saveAllocationAction} className="space-y-5"
      onSubmit={(event) => { if (!valid) event.preventDefault(); }}>
      <section aria-label="Allocation summary" className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111215] p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          <div className="min-w-0 border-r border-zinc-800 pr-3">
            <p className="text-xs font-medium text-zinc-400">Allocated to pots</p>
            <p className={`mt-1 text-3xl font-bold tracking-tight tabular-nums ${valid ? "text-zinc-100" : "text-red-400"}`}>{pct(total)}<span className="ml-0.5 text-lg">%</span></p>
          </div>
          <div className="min-w-0">
            <p className="break-words text-xs font-medium text-zinc-400">{profitName} · remaining</p>
            <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums" style={{ color: remainderColour }}>{pct(remainder)}<span className="ml-0.5 text-lg">%</span></p>
          </div>
        </div>
        <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-zinc-800" aria-label="Percentage breakdown">
          {segments.map((s) => s.value > 0 && (
            <div key={s.key} title={`${s.name}: ${pct(s.value)}%`}
              className="h-full transition-[width] duration-200"
              style={{ width: `${s.value / Math.max(10000, total) * 100}%`, background: s.colour }} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {segments.map((s) => (
            <span key={s.key} className="inline-flex min-w-0 items-center gap-1.5 text-xs text-zinc-400">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.colour }} />
              <span className="break-all">{s.name}</span>
              <span className="shrink-0 font-medium tabular-nums text-zinc-200">{pct(s.value)}%</span>
            </span>
          ))}
        </div>
        {!valid && <p role="alert" className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">Allocation cannot exceed 100%. Reduce the percentages before saving.</p>}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-100">Pot allocations</h2>
        <p className="text-xs text-zinc-500">{rows.length} editable {rows.length === 1 ? "pot" : "pots"}</p>
      </div>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r, i) => {
          const value = bps(draft[r.id] ?? r.pct);
          const colour = potColour(r.type === "CUSTOM" ? r.id : r.type, i);
          const rangeMax = Math.max(0, 10000 - (total - value));
          const isBillReserve = r.type === "GST" || r.type === "SERVICE_CHARGES";
          return (
            <li key={r.id} className="min-w-0 rounded-xl border border-zinc-800 bg-[#0d0e11] p-4 transition-colors hover:border-zinc-700">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-zinc-100">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour }} />
                  <span className="break-words">{r.name}</span>
                  <input type="hidden" name={`pct:${r.id}`} value={pct(value)} />
                </div>
                <div className="flex shrink-0 items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 focus-within:border-[#39ff6a]">
                  <input type="text" inputMode="decimal" aria-label={`${r.name} percentage`}
                    aria-invalid={value > 10000}
                    value={draft[r.id] ?? String(r.pct)}
                    onChange={(event) => setOne(r.id, event.target.value)}
                    onBlur={() => setOne(r.id, pct(value))}
                    style={{ outline: "none", outlineOffset: 0 }}
                    className="w-14 bg-transparent py-2 text-right text-base font-semibold tabular-nums text-zinc-100 outline-none" />
                  <span className="ml-1 text-xs text-zinc-400">%</span>
                </div>
              </div>
              <input type="range" min={0} max={100} step={0.01} value={Math.min(10000, value) / 100}
                aria-label={`${r.name} allocation slider`}
                onChange={(event) => setOne(r.id, pct(Math.min(bps(event.target.value), rangeMax)))}
                className="mt-5 h-1.5 w-full cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-zinc-400 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#111215] [&::-webkit-slider-thumb]:bg-[var(--pot-colour)] [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#111215] [&::-moz-range-thumb]:bg-[var(--pot-colour)]"
                style={{ "--pot-colour": colour, background: `linear-gradient(to right, ${colour} 0%, ${colour} ${Math.min(100, value / 100)}%, #292b30 ${Math.min(100, value / 100)}%, #292b30 100%)` } as CSSProperties} />
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span>{isBillReserve ? "0% = exact bill amount" : "Share of eligible sales"}</span>
                <span className="shrink-0">100%</span>
              </div>
            </li>
          );
        })}
        <li className="flex min-w-0 flex-col justify-between rounded-xl border bg-[#12150e] p-4" style={{ borderColor: remainderColour + "45" }}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Lock className="h-3.5 w-3.5 shrink-0" style={{ color: remainderColour }} aria-hidden="true" />
                <span className="break-words">{profitName}</span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">Automatic remainder</p>
            </div>
            <p className="shrink-0 text-2xl font-bold tracking-tight tabular-nums" style={{ color: remainderColour }}>{pct(remainder)}%</p>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-800">
            <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${remainder / 100}%`, background: remainderColour }} />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400"><ArrowRight className="h-3 w-3" aria-hidden="true" /> Remaining share is assigned here</p>
        </li>
      </ul>

      <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-[#111215] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <p role="status" className="text-xs text-zinc-400">
          {dirty ? "Unsaved changes" : "No unsaved changes"} <span className="text-zinc-600">·</span> Applies to future sales only.
        </p>
        <FormButtons valid={valid} dirty={dirty} reset={() => setDraft(initialValues(rows))} />
      </div>
    </form>
  );
}
