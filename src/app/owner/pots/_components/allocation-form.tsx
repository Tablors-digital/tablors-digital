"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { saveAllocationAction } from "@/server/modules/pots/allocation-actions";
import { potColour } from "@/components/pots/tones";

type Row = { id: string; name: string; type: string; pct: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

function SaveButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="rounded-lg px-4 py-2 text-sm font-medium text-black disabled:cursor-not-allowed disabled:opacity-50"
      style={{ background: "var(--color-gold-500)" }}
    >
      {pending ? "Saving…" : "Save split"}
    </button>
  );
}

export function AllocationForm({ rows, profitName }: { rows: Row[]; profitName: string }) {
  const [pct, setPct] = useState<Record<string, number>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, r.pct])),
  );
  const total = round2(Object.values(pct).reduce((a, b) => a + b, 0));
  const profit = round2(100 - total);

  function setOne(id: string, raw: number) {
    const others = total - (pct[id] ?? 0);
    const max = Math.max(0, round2(100 - others));
    const value = Math.min(Math.max(0, Number.isFinite(raw) ? raw : 0), max);
    setPct((p) => ({ ...p, [id]: round2(value) }));
  }

  const segments = [
    ...rows.map((r, i) => ({ key: r.id, label: r.name, value: pct[r.id] ?? 0, colour: potColour(r.type === "CUSTOM" ? r.id : r.type, i) })),
    { key: "profit", label: profitName, value: Math.max(0, profit), colour: potColour("OWNER_PROFIT") },
  ];

  return (
    <form action={saveAllocationAction} className="space-y-5">
      <div>
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-zinc-800">
          {segments.map((s) => (
            <div key={s.key} title={`${s.label} ${s.value}%`} style={{ width: `${s.value}%`, background: s.colour }} />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-400">
          {segments.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: s.colour }} />
              {s.label} <span className="tabular-nums text-zinc-200">{s.value}%</span>
            </span>
          ))}
        </div>
      </div>

      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.id} className="rounded-xl border border-zinc-800 bg-black/30 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-zinc-100">{r.name}</span>
              <span className="flex items-center gap-1.5">
                <input
                  name={`pct:${r.id}`}
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  inputMode="decimal"
                  value={pct[r.id] ?? 0}
                  onChange={(e) => setOne(r.id, Number(e.target.value))}
                  aria-label={`${r.name} percentage`}
                  className="w-20 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-right text-sm tabular-nums text-zinc-100 outline-none focus:border-[var(--color-gold-500)]"
                />
                <span className="text-sm text-zinc-400">%</span>
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={pct[r.id] ?? 0}
              onChange={(e) => setOne(r.id, Number(e.target.value))}
              aria-label={`${r.name} slider`}
              className="mt-3 w-full cursor-pointer"
              style={{ accentColor: potColour(r.type === "CUSTOM" ? r.id : r.type, i) }}
            />
            {r.type === "GST" || r.type === "SERVICE_CHARGES" ? (
              <p className="mt-1.5 text-[11px] text-zinc-500">Leave at 0% to fill this pot with the exact amount from each bill.</p>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black/30 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-zinc-100">{profitName}</p>
          <p className="text-[11px] text-zinc-500">Gets everything not given to the pots above</p>
        </div>
        <p className="text-lg font-semibold tabular-nums" style={{ color: "var(--color-radium-500)" }}>{profit}%</p>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-zinc-500">Pots above use <span className="tabular-nums text-zinc-300">{total}%</span> of each sale</p>
        <SaveButton disabled={total > 100} />
      </div>
    </form>
  );
}