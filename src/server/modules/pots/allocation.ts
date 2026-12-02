import { ruleId, type AllocationRule } from "./rules";

/** Owner's split. Shares are basis points (10000 = 100%). Owner Profit is not stored: it gets the remainder. */
export interface AllocationSplit {
  bps: Record<string, number>;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const EMPTY_SPLIT: AllocationSplit = { bps: {}, version: 0, updatedAt: null, updatedBy: null };

type PotLike = { id: string; type: string; name: string };

/**
 * Only Owner Profit is not editable: it always takes the remainder so the split totals 100%.
 * GST and Service Charges now have their own percentage like every other pot.
 * (A share of 0 for GST / Service Charges means "fill exactly from each bill", see payments.ts.)
 */
const NOT_EDITABLE = new Set(["OWNER_PROFIT"]);

export function editablePots<P extends PotLike>(pots: readonly P[]): P[] {
  return pots.filter((p) => !NOT_EDITABLE.has(p.type));
}

export function ownerProfitPot<P extends PotLike>(pots: readonly P[]): P | undefined {
  return pots.find((p) => p.type === "OWNER_PROFIT");
}

export function validateSplit(bps: Record<string, number>, allowedPotIds: readonly string[]): string | null {
  const allowed = new Set(allowedPotIds);
  let total = 0;
  for (const [id, v] of Object.entries(bps)) {
    if (!allowed.has(id)) return "Unknown pot in the split.";
    if (!Number.isInteger(v) || v < 0 || v > 10000) return "Each share must be between 0% and 100%.";
    total += v;
  }
  if (total > 10000) return "The shares add up to more than 100%.";
  return null;
}

/** Turns the split into engine rules: one PERCENTAGE per pot, then Owner Profit takes the REMAINING. */
export function splitToRules(businessId: string, split: AllocationSplit, pots: readonly PotLike[]): AllocationRule[] {
  const version = Math.max(1, split.version);
  const rules: AllocationRule[] = [];
  let priority = 10;

  for (const p of editablePots(pots)) {
    const bps = split.bps[p.id] ?? 0;
    if (bps <= 0) continue;
    const ruleKey = `split-${p.id}`;
    rules.push({
      id: ruleId(businessId, ruleKey, version), ruleKey, version, businessId, potId: p.id,
      method: "PERCENTAGE", value: bps, priority: priority++, cap: null, floor: null,
      effectiveFrom: new Date(0), effectiveTo: null, enabled: true,
    });
  }

  const profit = ownerProfitPot(pots);
  if (profit) {
    const ruleKey = `split-${profit.id}`;
    rules.push({
      id: ruleId(businessId, ruleKey, version), ruleKey, version, businessId, potId: profit.id,
      method: "REMAINING", value: 0, priority: 1000, cap: null, floor: null,
      effectiveFrom: new Date(0), effectiveTo: null, enabled: true,
    });
  }
  return rules;
}