"use client";
import { useRef } from "react";
import Link from "next/link";
import { EllipsisVertical, Plus } from "lucide-react";
import { useFormStatus } from "react-dom";
import { createPotAction, renamePotAction, deletePotAction, disablePotRulesAction } from "@/server/modules/pots/pot-actions";

const button = "rounded-lg border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800";
const input = "w-full rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-zinc-100";
function Submit({ label, danger = false }: { label: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={`${button} ${danger ? "border-red-900 text-red-400" : "border-green-800 text-green-300"} disabled:opacity-50`}>{pending ? "Saving…" : label}</button>;
}
export function AddPot() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className={`${button} inline-flex items-center gap-1.5`} onClick={() => dialog.current?.showModal()}><Plus className="h-4 w-4" /> Add New Pot</button>
    <dialog ref={dialog} className="m-auto w-[min(90vw,380px)] rounded-xl border border-zinc-700 bg-zinc-950 p-5 text-zinc-100 backdrop:bg-black/70">
      <h2 className="mb-3 font-semibold">Create financial pot</h2>
      <form action={createPotAction} onSubmit={() => dialog.current?.close()} className="space-y-3">
        <label className="block text-xs text-zinc-400">Pot name<input name="name" minLength={2} maxLength={40} required placeholder="e.g. Rent" className={input} /></label>
        <p className="text-xs text-zinc-500">Starts with zero balance. Set its share on Allocation.</p>
        <div className="flex justify-end gap-2"><button type="button" className={button} onClick={() => dialog.current?.close()}>Cancel</button><Submit label="Create pot" /></div>
      </form>
    </dialog>
  </>;
}
export function PotMenu({ id, name, type, balance, hasLegacyRules }: { id: string; name: string; type: string; balance: number; hasLegacyRules: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" aria-label={`Manage ${name}`} title={`Manage ${name}`} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" onClick={() => dialog.current?.showModal()}><EllipsisVertical className="h-5 w-5" /></button>
    <dialog ref={dialog} className="m-auto w-[min(90vw,400px)] rounded-xl border border-zinc-700 bg-zinc-950 p-5 text-zinc-100 backdrop:bg-black/70">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-semibold">Manage {name}</h2><button type="button" className={button} onClick={() => dialog.current?.close()}>Close</button></div>
      <form action={renamePotAction} onSubmit={() => dialog.current?.close()} className="space-y-3">
        <input type="hidden" name="potId" value={id} />
        <label className="block text-xs text-zinc-400">Pot name<input name="name" minLength={2} maxLength={40} required defaultValue={name} className={input} /></label>
        <Submit label="Save name" />
      </form>
      <div className="mt-4 flex flex-wrap gap-3 border-t border-zinc-800 pt-4 text-xs">
        <Link href={`/owner/pots/${encodeURIComponent(id)}`} onClick={() => dialog.current?.close()} className="text-green-300 underline">Balance, history & transfers</Link>
        <Link href="/owner/pots/allocation" onClick={() => dialog.current?.close()} className="text-green-300 underline">Allocation</Link>
      </div>
      {hasLegacyRules && <form action={disablePotRulesAction} className="mt-4 space-y-2" onSubmit={e => { if (!window.confirm("Disable legacy allocation rules for this pot? Rule history is retained.")) e.preventDefault(); else dialog.current?.close(); }}>
        <input type="hidden" name="potId" value={id} />
        <Submit label="Disable legacy rules" />
      </form>}
      <form action={deletePotAction} className="mt-4 space-y-3 border-t border-zinc-800 pt-4" onSubmit={e => { if (!window.confirm(`Delete “${name}”? Its transaction history will be retained.`)) e.preventDefault(); else dialog.current?.close(); }}>
        <input type="hidden" name="potId" value={id} />
        <p className="text-xs text-zinc-400">{balance !== 0 ? "Transfer the balance out before deleting this pot." : "Delete hides this pot from new allocations. History is retained; you can restore it later."}</p>
        {type === "OWNER_PROFIT" && <p className="text-xs text-amber-400">Future leftover sales will remain unallocated.</p>}
        {(type === "GST" || type === "SERVICE_CHARGES") && <p className="text-xs text-amber-400">Future bill amounts for this category will remain unallocated; review your reserves.</p>}
        {type === "SALARY" && <p className="text-xs text-amber-400">Payroll funding will be unavailable until restored.</p>}
        {balance === 0 && <Submit label="Delete pot" danger />}
      </form>
    </dialog>
  </>;
}
