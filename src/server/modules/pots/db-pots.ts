import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { withTenantDb } from "@/server/db/client";
import { appDocuments, ledgerBalances, ledgerEntries, pots } from "@/server/db/schema";
import { archiveBlockReason } from "./archive-policy";
import { EMPTY_SPLIT, validateSplit, editablePots, type AllocationSplit } from "./allocation";

export type PotResult = { ok: true; id?: string } | { ok: false; message: string };
const scope = (businessId: string, id: string) => and(eq(pots.businessId, businessId), eq(pots.id, id));
const documents = (businessId: string, id: string) => and(eq(appDocuments.restaurantId, businessId), eq(appDocuments.collection, "pots_state"), eq(appDocuments.id, id));
const nameError = (name: string) => name.length < 2 || name.length > 40;
const errorResult = (err: unknown): PotResult => {
  const e = err as { code?: string; cause?: { code?: string } };
  return { ok: false, message: (e.code ?? e.cause?.code) === "23505" ? "A pot with that name already exists." : "Could not save pot. Please try again." };
};

export async function listPotsDb(businessId: string, includeArchived = false) {
  return withTenantDb(businessId, tx => tx.select().from(pots)
    .where(and(eq(pots.businessId, businessId), includeArchived ? undefined : isNull(pots.archivedAt)))
    .orderBy(asc(pots.createdAt), asc(pots.id)));
}
export async function createPotDb(businessId: string, name: string): Promise<PotResult> {
  const clean = name.trim();
  if (nameError(clean)) return { ok: false, message: "Name must be 2–40 characters." };
  try {
    const id = `pot_${randomUUID()}`;
    await withTenantDb(businessId, tx => tx.insert(pots).values({ id, businessId, type: "CUSTOM", name: clean }));
    return { ok: true, id };
  } catch (err) { return errorResult(err); }
}
export async function renamePotDb(businessId: string, id: string, name: string): Promise<PotResult> {
  const clean = name.trim();
  if (nameError(clean)) return { ok: false, message: "Name must be 2–40 characters." };
  try {
    const r = await withTenantDb(businessId, tx => tx.update(pots).set({ name: clean, updatedAt: new Date() })
      .where(and(scope(businessId, id), isNull(pots.archivedAt))).returning({ id: pots.id }));
    return r.length ? { ok: true } : { ok: false, message: "Pot not found." };
  } catch (err) { return errorResult(err); }
}

/** Allocation and archiving share a transaction-level config lock. */
export async function saveSplitDb(businessId: string, bps: Record<string, number>, actorId: string): Promise<AllocationSplit> {
  return withTenantDb(businessId, async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${businessId}), 48201)`);
    const active = await tx.select().from(pots).where(and(eq(pots.businessId, businessId), isNull(pots.archivedAt)));
    const err = validateSplit(bps, editablePots(active).map(p => p.id));
    if (err) throw new Error(err);
    const [row] = await tx.select().from(appDocuments).where(documents(businessId, "allocation")).for("update");
    const old = (row?.data as AllocationSplit | undefined) ?? EMPTY_SPLIT;
    const next = { bps, version: old.version + 1, updatedAt: new Date().toISOString(), updatedBy: actorId };
    await tx.insert(appDocuments).values({ restaurantId: businessId, collection: "pots_state", id: "allocation", data: next })
      .onConflictDoUpdate({ target: [appDocuments.restaurantId, appDocuments.collection, appDocuments.id], set: { data: next, updatedAt: new Date() } });
    return next;
  });
}

/** Soft-delete any pot, including defaults, without touching immutable ledger history. */
export async function deletePotDb(businessId: string, id: string, actorId = "owner"): Promise<PotResult> {
  try {
    return await withTenantDb(businessId, async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${businessId}), 48201)`);
      const [pot] = await tx.select().from(pots).where(and(scope(businessId, id), isNull(pots.archivedAt))).for("update");
      if (!pot) return { ok: false, message: "Pot not found." };
      const account = `POT:${id}`;
      const [bal] = await tx.select().from(ledgerBalances).where(and(eq(ledgerBalances.businessId, businessId), eq(ledgerBalances.account, account))).for("update");
      const [sum] = await tx.select({ total: sql<number>`coalesce(sum(${ledgerEntries.amountPaise}), 0)`.mapWith(Number) })
        .from(ledgerEntries).where(and(eq(ledgerEntries.businessId, businessId), eq(ledgerEntries.account, account)));
      if ((bal?.balancePaise ?? 0) !== 0 || sum.total !== 0) return { ok: false, message: "Transfer the remaining balance out first." };
      const rows = await tx.select().from(appDocuments).where(and(eq(appDocuments.restaurantId, businessId), eq(appDocuments.collection, "pots_state"))).for("update");
      const docs = new Map(rows.map(r => [r.id, r.data]));
      const reason = archiveBlockReason(id, 0,
        (docs.get("payouts") ?? []) as Parameters<typeof archiveBlockReason>[2],
        (docs.get("payroll") ?? []) as Parameters<typeof archiveBlockReason>[3],
        (docs.get("rules") ?? []) as Parameters<typeof archiveBlockReason>[4]);
      if (reason) return { ok: false, message: reason };
      const split = (docs.get("allocation") as AllocationSplit | undefined) ?? EMPTY_SPLIT;
      if (Object.hasOwn(split.bps, id)) {
        const bps = { ...split.bps }; delete bps[id];
        const next = { bps, version: split.version + 1, updatedAt: new Date().toISOString(), updatedBy: actorId };
        await tx.update(appDocuments).set({ data: next, updatedAt: new Date() }).where(documents(businessId, "allocation"));
      }
      await tx.update(pots).set({ archivedAt: new Date(), updatedAt: new Date() }).where(scope(businessId, id));
      return { ok: true };
    });
  } catch (err) { console.error("[pots] archive failed", err); return errorResult(err); }
}

export async function restorePotDb(businessId: string, id: string): Promise<PotResult> {
  try {
    const rows = await withTenantDb(businessId, tx => tx.update(pots).set({ archivedAt: null, updatedAt: new Date() })
      .where(and(scope(businessId, id), sql`${pots.archivedAt} is not null`)).returning({ id: pots.id }));
    return rows.length ? { ok: true } : { ok: false, message: "Archived pot not found." };
  } catch (err) { return errorResult(err); }
}
