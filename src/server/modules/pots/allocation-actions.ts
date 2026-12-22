"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getDemoSession } from "@/server/modules/auth/session";
import { getPotsPinVerified } from "@/server/modules/auth/pots-session";
import { editablePots, validateSplit } from "./allocation";
import { ensurePotsRuntime, saveAllocationSplit, flushPotsPersistence } from "./runtime";
import { potsBusinessId } from "./business-scope";
import { sweepUnallocated } from "./sweep";

function back(code: string): never {
  redirect(`/owner/pots/allocation?notice=${encodeURIComponent(code)}`);
}

function backToOverview(code: string): never {
  redirect(`/owner/pots?notice=${encodeURIComponent(code)}`);
}

export async function saveAllocationAction(formData: FormData): Promise<void> {
  const session = await getDemoSession();
  if (!session || session.role !== "owner") return back("forbidden");
  if (!(await getPotsPinVerified())) return back("step-up-required");

  const rt = await ensurePotsRuntime(potsBusinessId(session.restaurantId));
  const allowed = editablePots(rt.pots).map((p) => p.id);

  const bps: Record<string, number> = {};
  for (const id of allowed) {
    const raw = formData.get(`pct:${id}`);
    const t = typeof raw === "string" ? raw.trim() : "";
    if (t === "") continue;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return back("invalid-value");
    const b = Math.round(Number(t) * 100);
    if (b > 0) bps[id] = b;
  }

  const err = validateSplit(bps, allowed);
  if (err) return back(`allocation-error:${err}`);

  let saved = false;
  try {
    await saveAllocationSplit(rt, bps, "owner");
    saved = true;
  } catch (e) {
    console.error("[pots] failed to save allocation split:", e);
  }
  if (!saved) return back("save-failed");

  rt.audit.record({
    businessId: rt.restaurantId,
    actorId: "owner",
    action: "ALLOCATION_CHANGED",
    entity: "allocation",
    entityId: "split",
    after: bps,
    at: new Date(),
  });

  await flushPotsPersistence(rt);
  revalidatePath("/owner/pots");
  revalidatePath("/owner/pots/allocation");
  return back("saved");
}

/** Moves money left in "Not in a pot yet" into the pots using the saved split. */
export async function sweepUnallocatedAction(): Promise<void> {
  const session = await getDemoSession();
  if (!session || session.role !== "owner") return backToOverview("sweep-forbidden");
  if (!(await getPotsPinVerified())) return backToOverview("sweep-pin");

  const rt = await ensurePotsRuntime(potsBusinessId(session.restaurantId));
  let code = "sweep-failed";
  try {
    const r = sweepUnallocated(rt, "owner");
    await flushPotsPersistence(rt);
    code = r.status === "SWEPT" ? `sweep-ok:${r.moved}` : r.status === "NO_SPLIT" ? "sweep-no-split" : "sweep-nothing";
  } catch (e) {
    console.error("[pots] failed to move unallocated funds:", e);
  }

  revalidatePath("/owner/pots");
  revalidatePath("/owner/pots/allocation");
  return backToOverview(code);
}