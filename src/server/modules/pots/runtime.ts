import { and, asc, eq } from "drizzle-orm";
import { db, withTenantDb } from "@/server/db/client";
import { appDocuments, ledgerEntries, ledgerJournals, pots as potsTable } from "@/server/db/schema";
import { getDoc, putDoc } from "@/server/modules/data/documents";
import { postJournalDb } from "./db-ledger";
import { listPotsDb, saveSplitDb } from "./db-pots";
import { Ledger, type Account, type Leg } from "./ledger";
import { PaymentService } from "./payments";
import { PayoutService, type Payout } from "./payouts";
import { PayrollService, type PayrollRun } from "./payroll";
import { Directory, type Employee, type Vendor } from "./directory";
import type { AllocationRule } from "./rules";
import { EMPTY_SPLIT, splitToRules, type AllocationSplit } from "./allocation";
import {
  AlertCenter,
  AuditLog,
  DEFAULT_POTS,
  RuleRegistry,
  createCustomPot,
  createDefaultPots,
  type ActorRole,
  type AuditEntry,
  type OwnerAlert,
  type Pot,
  type PotType,
} from "./support";

import { DEMO_BUSINESS_ID } from "./business-scope";
export { DEMO_BUSINESS_ID } from "./business-scope";

export interface PotsRuntime {
  restaurantId: string;
  ledger: Ledger;
  audit: AuditLog;
  alerts: AlertCenter;
  registry: RuleRegistry;
  allocation: { split: AllocationSplit };
  payments: PaymentService;
  payouts: PayoutService;
  payroll: PayrollService;
  directory: Directory;
  pots: Pot[];
  potIds: string[];
  archivedPots?: Pot[];
}

const DOC_COLLECTION = "pots_state";

async function saveStateDoc(restaurantId: string, key: string, payload: unknown): Promise<void> {
  try {
    await putDoc(restaurantId, DOC_COLLECTION, key, payload);
  } catch (err) {
    console.error(`[pots-db] failed to persist ${key} for ${restaurantId}:`, err);
  }
}

function reviveDates<T>(val: T): T {
  if (Array.isArray(val)) return val.map(reviveDates) as unknown as T;
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (
        typeof v === "string" &&
        (k === "at" || k === "createdAt" || k === "approvedAt" || k === "effectiveFrom" || k === "effectiveTo") &&
        !Number.isNaN(Date.parse(v))
      ) {
        out[k] = new Date(v);
      } else {
        out[k] = reviveDates(v);
      }
    }
    return out as T;
  }
  return val;
}

const pendingWrites = new WeakMap<PotsRuntime, Promise<void>>();
const hydrated = new WeakSet<PotsRuntime>();
const replayPosts = new WeakMap<PotsRuntime, Ledger["post"]>();
function track(rt: PotsRuntime, task: () => Promise<unknown>): void {
  const previous = pendingWrites.get(rt) ?? Promise.resolve();
  const next = previous.then(async () => { await task(); });
  pendingWrites.set(rt, next);
  void next.catch(() => {});
}
export async function flushPotsPersistence(rt: PotsRuntime): Promise<void> {
  const pending = pendingWrites.get(rt);
  if (!pending) return;
  try { await pending; }
  catch (e) { getRuntimeMap().delete(rt.restaurantId); throw e; }
  finally { if (pendingWrites.get(rt) === pending) pendingWrites.delete(rt); }
}

function attachPersistence(rt: PotsRuntime): void {
  const tenantId = rt.restaurantId;

  const origPost = rt.ledger.post.bind(rt.ledger);
  replayPosts.set(rt, origPost);
  rt.ledger.post = (businessId: string, key: string, sourceId: string, legs: Leg[], actorId: string, at: Date, reason?: string) => {
    const scopedBusinessId = businessId || tenantId;
    const wrote = origPost(scopedBusinessId, key, sourceId, legs, actorId, at, reason);
    if (wrote) {
      track(rt, () => postJournalDb({ businessId: scopedBusinessId, key, sourceId, legs, actorId, at, reason }));
    }
    return wrote;
  };

  const origAudit = rt.audit.record.bind(rt.audit);
  rt.audit.record = (e) => {
    const row = origAudit({ ...e, businessId: e.businessId || tenantId });
    track(rt, () => putDoc(tenantId, DOC_COLLECTION, "audit", rt.audit.list(tenantId)));
    return row;
  };

  const origAlert = rt.alerts.raise.bind(rt.alerts);
  rt.alerts.raise = (businessId, code, message, at, data) => {
    const row = origAlert(businessId || tenantId, code, message, at, data);
    void saveStateDoc(tenantId, "alerts", rt.alerts.list(tenantId));
    return row;
  };

  const origPublish = rt.registry.publish.bind(rt.registry);
  rt.registry.publish = (businessId, input, actor, ctx) => {
    const rule = origPublish(businessId || tenantId, input, actor, ctx);
    track(rt, () => putDoc(tenantId, DOC_COLLECTION, "rules", rt.registry.forBusiness(tenantId)));
    return rule;
  };

  const persistPayouts = () => track(rt, () => putDoc(tenantId, DOC_COLLECTION, "payouts", rt.payouts.list(tenantId)));
  const origReq = rt.payouts.requestPayout.bind(rt.payouts);
  rt.payouts.requestPayout = (i) => { const p = origReq({ ...i, businessId: i.businessId || tenantId }); void persistPayouts(); return p; };
  const origApp = rt.payouts.approvePayout.bind(rt.payouts);
  rt.payouts.approvePayout = (i) => { const p = origApp(i); void persistPayouts(); return p; };
  const origCan = rt.payouts.cancelPayout.bind(rt.payouts);
  rt.payouts.cancelPayout = (id, a, r) => { const p = origCan(id, a, r); void persistPayouts(); return p; };
  const origExe = rt.payouts.executePayout.bind(rt.payouts);
  rt.payouts.executePayout = (id, res, at) => { const p = origExe(id, res, at); void persistPayouts(); return p; };

  const persistPayroll = () => track(rt, () => putDoc(tenantId, DOC_COLLECTION, "payroll", rt.payroll.list(tenantId)));
  const origCreateRun = rt.payroll.createRun.bind(rt.payroll);
  rt.payroll.createRun = (i) => { const r = origCreateRun({ ...i, businessId: i.businessId || tenantId }); void persistPayroll(); return r; };
  const origAdjItem = rt.payroll.adjustItem.bind(rt.payroll);
  rt.payroll.adjustItem = (i) => { const x = origAdjItem(i); void persistPayroll(); return x; };
  const origAppRun = rt.payroll.approve.bind(rt.payroll);
  rt.payroll.approve = (i) => { const r = origAppRun(i); void persistPayroll(); return r; };
  const origExeRun = rt.payroll.execute.bind(rt.payroll);
  rt.payroll.execute = (i) => { const r = origExeRun(i); void persistPayroll(); return r; };

  const persistDir = () =>
    saveStateDoc(tenantId, "directory", {
      employees: rt.directory.employees(tenantId),
      vendors: rt.directory.vendors(tenantId),
    });
  const origAddEmp = rt.directory.addEmployee.bind(rt.directory);
  rt.directory.addEmployee = (b, i, r) => { const e = origAddEmp(b || tenantId, i, r); void persistDir(); return e; };
  const origAddVen = rt.directory.addVendor.bind(rt.directory);
  rt.directory.addVendor = (b, i, r) => { const v = origAddVen(b || tenantId, i, r); void persistDir(); return v; };
}

function buildEmpty(restaurantId: string): PotsRuntime {
  const ledger = new Ledger();
  const audit = new AuditLog();
  const alerts = new AlertCenter();
  const registry = new RuleRegistry(audit, alerts);
  const pots = createDefaultPots(restaurantId);
  const potIds = pots.map((p) => p.id);
  const allocation = { split: EMPTY_SPLIT };
  const payments = new PaymentService({
    ledger,
    audit,
    alerts,
    potIds: () => potIds,
    getRules: (businessId) => splitToRules(businessId, allocation.split, pots),
    potIdByType: (type) => pots.find((p) => p.type === type)?.id,
  });
  const payouts = new PayoutService({ ledger, audit, alerts, potIds: () => potIds });
  return {
    restaurantId,
    ledger,
    audit,
    alerts,
    registry,
    allocation,
    payments,
    payouts,
    payroll: new PayrollService(payouts),
    directory: new Directory(),
    pots,
    potIds,
  };
}

async function syncLedger(rt: PotsRuntime): Promise<void> {
  const tenantId = rt.restaurantId;
  const { journals, entries } = await withTenantDb(tenantId, async tx => {
    const journals = await tx.select().from(ledgerJournals).where(eq(ledgerJournals.businessId, tenantId)).orderBy(asc(ledgerJournals.createdAt));
    const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.businessId, tenantId)).orderBy(asc(ledgerEntries.createdAt));
    return { journals, entries };
  });
  const entriesByJournal = new Map<string, typeof entries>();
  for (const e of entries) {
    const arr = entriesByJournal.get(e.journalId) ?? [];
    arr.push(e);
    entriesByJournal.set(e.journalId, arr);
  }

  for (const j of journals) {
    const jEntries = entriesByJournal.get(j.id) ?? [];
    if (jEntries.length === 0) continue;
    (replayPosts.get(rt) ?? rt.ledger.post.bind(rt.ledger))(
      j.businessId,
      j.idempotencyKey,
      j.sourceId,
      jEntries.map((e) => ({
        account: e.account as Account,
        amount: e.amountPaise,
        sourceType: e.sourceType as Leg["sourceType"],
        ruleId: e.ruleId ?? undefined,
        ruleVersion: e.ruleVersion ?? undefined,
      })),
      j.actorId,
      j.createdAt,
      j.reason ?? undefined,
    );
  }

}

async function hydrateFromDb(rt: PotsRuntime): Promise<void> {
  const tenantId = rt.restaurantId;

  for (const d of DEFAULT_POTS) {
    await withTenantDb(tenantId, tx => tx.insert(potsTable)
      .values({ id: `${tenantId}:${d.type}`, businessId: tenantId, type: d.type, name: d.name })
      .onConflictDoNothing());
  }
  await loadPotDefinitions(rt);

  await syncLedger(rt);

  const docs = await withTenantDb(tenantId, tx => tx.select().from(appDocuments).where(and(eq(appDocuments.restaurantId, tenantId), eq(appDocuments.collection, DOC_COLLECTION))));
  const byId = new Map(docs.map((d) => [d.id, reviveDates(d.data)]));

  

  const savedAllocation = byId.get("allocation") as AllocationSplit | undefined;
  if (savedAllocation && typeof savedAllocation === "object" && savedAllocation.bps) {
    rt.allocation.split = savedAllocation;
  }

  const savedPayouts = byId.get("payouts") as Payout[] | undefined;
  if (Array.isArray(savedPayouts)) {
    const map = (rt.payouts as unknown as { payouts: Map<string, Payout> }).payouts;
    for (const p of savedPayouts) map.set(p.id, p);
  }

  const savedPayroll = byId.get("payroll") as PayrollRun[] | undefined;
  if (Array.isArray(savedPayroll)) {
    const map = (rt.payroll as unknown as { runs: Map<string, PayrollRun> }).runs;
    for (const r of savedPayroll) map.set(r.id, r);
  }

  const savedDir = byId.get("directory") as { employees?: Employee[]; vendors?: Vendor[] } | undefined;
  if (savedDir) {
    const empMap = (rt.directory as unknown as { emps: Map<string, Employee> }).emps;
    const venMap = (rt.directory as unknown as { vends: Map<string, Vendor> }).vends;
    for (const e of savedDir.employees ?? []) empMap.set(e.id, e);
    for (const v of savedDir.vendors ?? []) venMap.set(v.id, v);
  }

  const savedAudit = byId.get("audit") as AuditEntry[] | undefined;
  if (Array.isArray(savedAudit)) {
    (rt.audit as unknown as { rows: AuditEntry[] }).rows.push(...savedAudit);
  }

  const savedAlerts = byId.get("alerts") as OwnerAlert[] | undefined;
  if (Array.isArray(savedAlerts)) {
    (rt.alerts as unknown as { rows: OwnerAlert[] }).rows.push(...savedAlerts);
  }
}

export async function addCustomPot(
  rt: PotsRuntime,
  name: string,
  role: ActorRole,
  actorId = "owner",
  restaurantId = rt.restaurantId,
): Promise<Pot> {
  const pot = createCustomPot(restaurantId, name, rt.pots, role);
  await db.insert(potsTable).values({ id: pot.id, businessId: restaurantId, type: "CUSTOM", name: pot.name });
  rt.pots.push(pot);
  rt.potIds.push(pot.id);
  rt.audit.record({
    businessId: restaurantId,
    actorId,
    action: "POT_CREATED",
    entity: "pot",
    entityId: pot.id,
    after: pot,
    at: new Date(),
  });
  return pot;
}

export async function saveAllocationSplit(
  rt: PotsRuntime,
  bps: Record<string, number>,
  actorId: string,
): Promise<AllocationSplit> {
  const next = await saveSplitDb(rt.restaurantId, bps, actorId);
  rt.allocation.split = next;
  return next;
}

const g = globalThis as unknown as {
  __tablorsPotsRuntimes?: Map<string, PotsRuntime>;
  __tablorsPotsHydrating?: Map<string, Promise<PotsRuntime>>;
};

function getRuntimeMap(): Map<string, PotsRuntime> {
  return (g.__tablorsPotsRuntimes ??= new Map<string, PotsRuntime>());
}

function getHydratingMap(): Map<string, Promise<PotsRuntime>> {
  return (g.__tablorsPotsHydrating ??= new Map<string, Promise<PotsRuntime>>());
}

export async function ensurePotsRuntime(restaurantId = DEMO_BUSINESS_ID): Promise<PotsRuntime> {
  const tenantId = restaurantId || DEMO_BUSINESS_ID;
  const existing = getRuntimeMap().get(tenantId);
  if (existing && hydrated.has(existing)) {
    await flushPotsPersistence(existing);
    await syncLedger(existing);
    await loadPotDefinitions(existing);
    return existing;
  }

  const hydrating = getHydratingMap();
  const inflight = hydrating.get(tenantId);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const rt = buildEmpty(tenantId);
      await hydrateFromDb(rt);
      attachPersistence(rt);
      hydrated.add(rt);
      getRuntimeMap().set(tenantId, rt);
      return rt;
    } finally {
      hydrating.delete(tenantId);
    }
  })();

  hydrating.set(tenantId, promise);
  return promise;
}

export function getPotsRuntime(restaurantId = DEMO_BUSINESS_ID): PotsRuntime {
  const tenantId = restaurantId || DEMO_BUSINESS_ID;
  const map = getRuntimeMap();
  let rt = map.get(tenantId);
  if (!rt) {
    rt = buildEmpty(tenantId);
    attachPersistence(rt);
    map.set(tenantId, rt);
  }
  return rt;
}

async function loadPotDefinitions(rt: PotsRuntime): Promise<void> {
  const rows = await listPotsDb(rt.restaurantId, true);
  const active: Pot[] = [], archived: Pot[] = [];
  for (const p of rows) {
    const pot: Pot = { id: p.id, businessId: p.businessId, type: p.type as PotType, name: p.name, status: p.archivedAt ? "ARCHIVED" : "ACTIVE" };
    (p.archivedAt ? archived : active).push(pot);
  }
  rt.pots.splice(0, rt.pots.length, ...active);
  rt.potIds.splice(0, rt.potIds.length, ...active.map(p => p.id));
  rt.archivedPots = archived;
  const split = await getDoc<AllocationSplit>(rt.restaurantId, DOC_COLLECTION, "allocation");
  rt.allocation.split = split ?? EMPTY_SPLIT;
  const rules = await getDoc<AllocationRule[]>(rt.restaurantId, DOC_COLLECTION, "rules");
  const registryRules = (rt.registry as unknown as { rules: AllocationRule[] }).rules;
  registryRules.splice(0, registryRules.length, ...reviveDates(rules ?? []));
}

export async function refreshPotsList(restaurantId = DEMO_BUSINESS_ID): Promise<void> {
  await ensurePotsRuntime(restaurantId);
}

export function resetPotsRuntimeForTests(): void {
  g.__tablorsPotsRuntimes?.clear();
  g.__tablorsPotsHydrating?.clear();
}