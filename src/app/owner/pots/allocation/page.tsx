import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getOwnerPotsRuntime } from "@/server/modules/pots/owner-runtime";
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
  const rt = await getOwnerPotsRuntime();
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 sm:text-3xl">Allocation</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">Set each pot’s share of eligible sales. The remainder goes to {profit?.name ?? "Unallocated"}.</p>
        </div>
        <p className="text-xs text-zinc-500">{updated ? `Last saved ${updated}` : "No split saved yet"}</p>
      </div>

      {n && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${n.ok ? "border-[var(--color-radium-500)]/30 text-[var(--color-radium-500)]" : "border-red-500/30 text-red-400"}`}>
          {n.text}
        </p>
      )}

      <section aria-label="Edit allocations">
        <AllocationForm rows={rows} key={`${split.version}:${rows.map(r => r.id).join(",")}`} profitName={profit?.name ?? "Unallocated"} hasProfit={!!profit} />
      </section>
    </div>
  );
}