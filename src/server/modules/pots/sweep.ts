import { splitToRules } from "./allocation";
import { potAccount, type Leg } from "./ledger";
import { allocate, selectActiveRules } from "./rules";
import type { PotsRuntime } from "./runtime";

export type SweepResult =
  | { status: "SWEPT"; moved: number; stillUnallocated: number }
  | { status: "NOTHING_TO_MOVE" }
  | { status: "NO_SPLIT" };

/**
 * Moves money sitting in UNALLOCATED into the pots, using the owner's saved split and the same
 * allocation engine that new payments use. One balanced journal; the ledger stays reconciled.
 * Only the amount the engine can place is moved (if a split totals under 100% and there is no
 * Owner Profit pot, the rest stays unallocated).
 */
export function sweepUnallocated(rt: PotsRuntime, actorId: string, at: Date = new Date()): SweepResult {
  const biz = rt.restaurantId;
  const pending = rt.ledger.unallocated(biz);
  if (pending <= 0) return { status: "NOTHING_TO_MOVE" };
  if (Object.keys(rt.allocation.split.bps).length === 0) return { status: "NO_SPLIT" };

  const known = new Set(rt.potIds);
  const rules = selectActiveRules(splitToRules(biz, rt.allocation.split, rt.pots), biz, at).filter((r) => known.has(r.potId));
  const res = allocate({ eligible: pending, rules, at });
  if (res.allocated <= 0) return { status: "NOTHING_TO_MOVE" };

  const ruleIdOf = new Map(rules.map((r) => [`${r.ruleKey}:${r.version}`, r.id]));
  const legs: Leg[] = [{ account: "UNALLOCATED", amount: -res.allocated, sourceType: "ALLOCATION" }];
  for (const l of res.lines) {
    legs.push({
      account: potAccount(l.potId),
      amount: l.amount,
      sourceType: "ALLOCATION",
      ruleId: ruleIdOf.get(`${l.ruleKey}:${l.ruleVersion}`),
      ruleVersion: l.ruleVersion,
    });
  }

  const stamp = at.getTime();
  const wrote = rt.ledger.post(
    biz,
    `sweep:v${rt.allocation.split.version}:${stamp}`,
    `sweep-${stamp}`,
    legs,
    actorId,
    at,
    "Moved unallocated funds into pots using the saved split",
  );
  if (!wrote) return { status: "NOTHING_TO_MOVE" };

  rt.audit.record({
    businessId: biz,
    actorId,
    action: "ALLOCATION_CHANGED",
    entity: "allocation",
    entityId: "sweep",
    reason: "Moved unallocated funds into pots",
    after: { moved: res.allocated, lines: res.lines.map((l) => ({ potId: l.potId, amount: l.amount })) },
    at,
  });
  return { status: "SWEPT", moved: res.allocated, stillUnallocated: pending - res.allocated };
}