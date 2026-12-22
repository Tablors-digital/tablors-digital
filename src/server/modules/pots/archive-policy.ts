/** Shared checks for persisted and in-memory obligations. Never discard financial records. */
export function archiveBlockReason(
  id: string,
  balance: number,
  payouts: readonly { potId: string; status: string }[],
  payroll: readonly { potId: string; status: string }[],
  rules: readonly { potId: string; enabled: boolean; effectiveTo?: Date | string | null; ruleKey: string; version: number; effectiveFrom: Date | string }[],
  now = new Date(),
): string | null {
  if (balance !== 0) return "Transfer the remaining balance out first.";
  if (payouts.some(p => p.potId === id && ["PENDING_APPROVAL", "APPROVED"].includes(p.status)))
    return "Finish or cancel pending payouts first.";
  if (payroll.some(p => p.potId === id && p.status !== "COMPLETED"))
    return "Finish outstanding payroll runs first.";
  // An older rule can become effective again after a newer temporary rule expires.
  // A permanent disabled version is sufficient to supersede earlier rules.
  const candidates = rules.filter(r => r.potId === id && r.enabled &&
    (!r.effectiveTo || new Date(r.effectiveTo) > now));
  if (candidates.some(r => !rules.some(next => next.ruleKey === r.ruleKey &&
    next.version > r.version && !next.enabled && !next.effectiveTo &&
    new Date(next.effectiveFrom) <= now)))
    return "Disable active or scheduled rules for this pot before deleting.";
  return null;
}
