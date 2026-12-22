import { describe, expect, it } from "vitest";
import { archiveBlockReason } from "../src/server/modules/pots/archive-policy";
import { EMPTY_SPLIT, splitToRules, editablePots, validateSplit } from "../src/server/modules/pots/allocation";
import { createDefaultPots } from "../src/server/modules/pots/support";
import { Ledger } from "../src/server/modules/pots/ledger";
import { PaymentService } from "../src/server/modules/pots/payments";
import { AuditLog, AlertCenter } from "../src/server/modules/pots/support";

const B = "restaurant-A";
const defs = () => createDefaultPots(B);
const at = new Date("2026-12-22T12:00:00Z");

describe("dynamic pots", () => {
  it("every built-in can be archived at zero", () => {
    for (const pot of defs()) expect(archiveBlockReason(pot.id, 0, [], [], [])).toBeNull();
  });
  it("blocks funds and pending obligations", () => {
    const id = defs()[0].id;
    expect(archiveBlockReason(id, 1, [], [], [])).toContain("balance");
    expect(archiveBlockReason(id, 0, [{ potId: id, status: "APPROVED" }], [], [])).toContain("payouts");
    expect(archiveBlockReason(id, 0, [], [{ potId: id, status: "DRAFT" }], [])).toContain("payroll");
  });
  it("blocks scheduled rules unless permanently disabled", () => {
    const id = defs()[0].id;
    const rule = { potId: id, enabled: true, ruleKey: "gst", version: 1, effectiveFrom: new Date("2027-01-01") };
    expect(archiveBlockReason(id, 0, [], [], [rule], at)).toContain("rules");
    expect(archiveBlockReason(id, 0, [], [], [rule, { ...rule, version: 2, enabled: false, effectiveFrom: at }], at)).toBeNull();
  });
  it("supports custom pots, stable IDs and deleted pot exclusion", () => {
    const pots = [...defs(), { id: "custom-rent", type: "CUSTOM", name: "Rent" }];
    const id = pots[2].id;
    const split = { ...EMPTY_SPLIT, bps: { [id]: 2000, "custom-rent": 3000 } };
    expect(validateSplit(split.bps, editablePots(pots).map(p => p.id))).toBeNull();
    pots[2].name = "Stock";
    expect(splitToRules(B, split, pots).find(r => r.potId === id)?.value).toBe(2000);
    const active = pots.filter(p => p.id !== id && p.type !== "OWNER_PROFIT");
    expect(splitToRules(B, split, active).map(r => r.potId)).toEqual(["custom-rent"]);
  });
  it("keeps missing tax/service reserves and profit remainder unallocated, reconciles ledger", () => {
    const pots = [{ id: "rent", type: "CUSTOM", name: "Rent" }];
    const ledger = new Ledger();
    const payment = new PaymentService({ ledger, audit: new AuditLog(), alerts: new AlertCenter(),
      potIds: () => pots.map(p => p.id), getRules: () => splitToRules(B, { ...EMPTY_SPLIT, bps: { rent: 5000 } }, pots),
      potIdByType: type => pots.find(p => p.type === type)?.id });
    payment.handleEvent({ providerEventId: "e1", providerRef: "p1", businessId: B, billId: "b1",
      amount: 10000, gstPaise: 1000, serviceChargePaise: 1000, status: "SUCCESS", at });
    expect(ledger.potBalance(B, "rent")).toBe(4000);
    expect(ledger.unallocated(B)).toBe(6000);
    expect(ledger.reconcile(B, ["rent"]).ok).toBe(true);
  });
});
