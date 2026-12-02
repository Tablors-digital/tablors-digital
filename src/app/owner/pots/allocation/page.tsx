import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ensurePotsRuntime } from "@/server/modules/pots/runtime";
import { editablePots, ownerProfitPot } from "@/server/modules/pots/allocation";
import { AllocationForm } from "../_components/allocation-form";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, { text: string; ok?: boolean }> = {
  saved: { text: "Split saved. It applies to new sales from now on. Money already in \"Not in a pot yet\" can be moved on the Pots overview.", ok: true },
  forbidden: { text: "Only the owner can change the split." },
  "step-up-required": { text: "PIN verification is required to change the split." },
  "invalid-value": { text: "Enter percentages as numbers with up to 2 decimals." },
  "save-failed": { text: "Could not save the split. Please try again." },
};

export default async function AllocationPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  const rt = await ensurePotsRuntime();
  const split = rt.allocation.split;
  const rows = editablePots(rt.pots).map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    pct: (split.bps[p.id] ?? 0) / 100,
  }));
  const profit = ownerProfitPot(rt.pots);
  const n = notice
    ? NOTICES[notice] ?? (notice.startsWith("allocation-error:") ? { text: notice.slice(17) } : undefined)
    : undefined;
  const updated = split.updatedAt
    ? new Date(split.updatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })
    : null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <Link href="/owner/pots" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-zinc-200">
        <ArrowLeft className="h-4 w-4" /> Back to Pots
      </Link>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">Allocation</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-400">
          Decide what share of every sale goes into each pot. The shares can never add up to more than 100%, and whatever is left goes to Owner Profit.
          Changes apply to new sales only.
        </p>
        {updated ? <p className="mt-1 text-xs text-zinc-500">Last changed {updated}</p> : <p className="mt-1 text-xs text-zinc-500">No split saved yet: everything currently goes to Owner Profit.</p>}
      </div>

      {n && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${n.ok ? "border-[var(--color-radium-500)]/30 text-[var(--color-radium-500)]" : "border-red-500/30 text-red-400"}`}>
          {n.text}
        </p>
      )}

      <section className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5">
        <AllocationForm rows={rows} profitName={profit?.name ?? "Owner Profit"} />
      </section>
    </div>
  );
}