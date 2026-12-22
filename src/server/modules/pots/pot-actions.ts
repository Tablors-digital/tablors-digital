"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDemoSession } from "@/server/modules/auth/session";
import { getPotsPinVerified } from "@/server/modules/auth/pots-session";
import { potsBusinessId } from "./business-scope";
import { ensurePotsRuntime, flushPotsPersistence } from "./runtime";
import { createPotDb, deletePotDb, renamePotDb, restorePotDb, type PotResult } from "./db-pots";
import { archiveBlockReason } from "./archive-policy";

const txt = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v.trim() : ""; };
async function guard() {
  const session = await getDemoSession();
  if (!session || session.role !== "owner" || !session.restaurantId) redirect("/login");
  if (!(await getPotsPinVerified())) redirect("/owner/pots-pin");
  return { businessId: potsBusinessId(session.restaurantId), actorId: session.userId ?? "owner" };
}
function done(r: PotResult, message: string): never {
  revalidatePath("/owner/pots", "layout");
  redirect(`/owner/pots?notice=${encodeURIComponent(r.ok ? message : `error:${r.message}`)}`);
}
export async function createPotAction(f: FormData): Promise<void> {
  const g = await guard();
  await ensurePotsRuntime(g.businessId);
  return done(await createPotDb(g.businessId, txt(f, "name")), "Pot created.");
}
export async function renamePotAction(f: FormData): Promise<void> {
  const g = await guard();
  return done(await renamePotDb(g.businessId, txt(f, "potId"), txt(f, "name")), "Pot renamed.");
}
export async function deletePotAction(f: FormData): Promise<void> {
  const g = await guard();
  const id = txt(f, "potId");
  const rt = await ensurePotsRuntime(g.businessId);
  const reason = archiveBlockReason(id, rt.ledger.potBalance(g.businessId, id), rt.payouts.list(g.businessId),
    rt.payroll.list(g.businessId), rt.registry.forBusiness(g.businessId));
  if (reason) return done({ ok: false, message: reason }, "");
  await flushPotsPersistence(rt);
  return done(await deletePotDb(g.businessId, id, g.actorId), "Pot deleted. History retained.");
}
export async function restorePotAction(f: FormData): Promise<void> {
  const g = await guard();
  return done(await restorePotDb(g.businessId, txt(f, "potId")), "Pot restored. Review its allocation.");
}

export async function disablePotRulesAction(f: FormData): Promise<void> {
  const g = await guard();
  const id = txt(f, "potId");
  const rt = await ensurePotsRuntime(g.businessId);
  if (!rt.potIds.includes(id)) return done({ ok: false, message: "Pot not found." }, "");
  const rules = rt.registry.forBusiness(g.businessId);
  const now = new Date();
  const keys = new Set(rules.filter(r => r.potId === id && r.enabled && (!r.effectiveTo || r.effectiveTo > now)).map(r => r.ruleKey));
  for (const key of keys) {
    const latest = rules.filter(r => r.ruleKey === key).sort((a, b) => b.version - a.version)[0];
    // Do not disable a rule that was subsequently moved to another pot.
    if (latest.potId !== id && latest.enabled) return done({ ok: false, message: "An older rule targets this pot but its latest version targets another. Review rule history before deleting." }, "");
    rt.registry.publish(g.businessId, {
      ruleKey: key, potId: id, method: latest.method, value: latest.value, priority: latest.priority,
      cap: latest.cap, floor: latest.floor, effectiveFrom: now, enabled: false,
    }, { id: g.actorId, role: "OWNER" }, { stepUpVerified: true, reason: "Owner disabled legacy rules before deleting pot", at: now });
  }
  await flushPotsPersistence(rt);
  return done({ ok: true }, "Legacy rules disabled. Existing split is unchanged until deletion or editing.");
}
