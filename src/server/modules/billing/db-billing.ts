
import "server-only";

import { randomUUID } from "node:crypto";
import {
  and,
  desc,
  eq,
  gte,
  ne,
  notInArray, inArray } from "drizzle-orm";

import { db } from "@/server/db/client";
import { buildReceipt, type BillReceipt } from "./receipt";
import { computeBillBreakdown, RATE_LIMITS } from "@/lib/bill-breakdown";
import { computeOfferDiscounts } from "@/lib/offers-shared";
import { loadOffersExec, readBillOffers, writeBillOffers } from "@/server/modules/offers/store";

import {
  bills,
  orders,
  orderItems,
  orderEvents,
  payments,
  refunds,
  restaurantTables,
} from "@/server/db/schema";

import type {
  Bill,
  Payment,
  Refund,
  BillPaymentSummary,
  PaymentStatus,
  BillInput,
  IssueBillResult,
  OrderStatus,
  RecordPaymentInput,
  RecordPaymentResult,
  RefundResult,
  DailyCollection,
  PaymentMethod,
} from "@/server/modules/demo-store/store";

import {
  BILL_LIMITS,
  METHODS_REQUIRING_REFERENCE,
  PAYMENT_METHODS,
  RESTAURANT_TIME_ZONE,
  isPaymentMethod,
} from "@/server/modules/demo-store/store";

const TRANSACTION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-_/.]{5,39}$/;

type Exec = Pick<typeof db, "select">;
type BillRow = typeof bills.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;
type RefundRow = typeof refunds.$inferSelect;

// ---- mappers (DB paise → existing rupee-shaped types) ---------------------

function toBill(b: BillRow): Bill {
  return {
    id: b.id,
    orderId: b.orderId,
    tableId: b.tableId,
    subtotalRupees: b.subtotalPaise / 100,
    gstRupees: b.gstPaise / 100,
    discountRupees: b.discountPaise / 100,
    serviceChargeRupees: b.serviceChargePaise / 100,
    totalRupees: b.totalPaise / 100,
    additionalTaxRupees: b.additionalTaxPaise / 100,
    billNo: b.billNo ?? undefined,
    gstPercent: b.gstPercent,
    additionalTaxPercent: b.additionalTaxPercent,
    serviceChargePercent: b.serviceChargePercent,
    paymentMethod: b.paymentMethod,
    paidAt: b.paidAt ? b.paidAt.getTime() : null,
    createdAt: b.createdAt.getTime(),
  };
}

function toPayment(p: PaymentRow, bill: { orderId: string; tableId: string }): Payment {
  return {
    id: p.id,
    billId: p.billId,
    orderId: bill.orderId,
    tableId: bill.tableId,
    method: p.method,
    amountRupees: p.amountPaise / 100,
    transactionId: p.transactionId,
    paidAt: p.createdAt.getTime(),
  };
}

function toRefund(r: RefundRow): Refund {
  return {
    id: r.id,
    paymentId: r.paymentId,
    billId: r.billId,
    amountRupees: r.amountPaise / 100,
    reason: r.reason,
    status: "completed",
    refundedAt: r.createdAt.getTime(),
  };
}

async function summaryFor(exec: Exec, bill: Bill): Promise<BillPaymentSummary> {
  const payRows = await exec.select().from(payments).where(eq(payments.billId, bill.id));
  const refRows = await exec.select().from(refunds).where(eq(refunds.billId, bill.id));
  return buildSummary(bill, payRows, refRows);
}

function buildSummary(
  bill: Bill,
  payRows: PaymentRow[],
  refRows: RefundRow[],
): BillPaymentSummary {
  payRows = [...payRows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const billPayments = payRows.map((p) => toPayment(p, bill));
  const billRefunds = refRows.map(toRefund);

  const paid = billPayments.reduce((s, p) => s + p.amountRupees, 0);
  const refunded = billRefunds.reduce((s, r) => s + r.amountRupees, 0);
  const remaining = Math.max(0, bill.totalRupees - paid);

  let status: PaymentStatus;
  if (bill.paidAt === null) status = paid > 0 ? "partial" : "unpaid";
  else status = paid > 0 && refunded >= paid ? "refunded" : "paid";

  return {
    billId: bill.id,
    totalRupees: bill.totalRupees,
    paidRupees: paid,
    refundedRupees: refunded,
    remainingRupees: remaining,
    status,
    payments: billPayments,
    refunds: billRefunds,
  };
}

// ---- reads ----------------------------------------------------------------

/** Adds each bill's human-readable order number (one extra query for the whole list). */
async function withOrderNos(list: Bill[]): Promise<Bill[]> {
  if (list.length === 0) return list;
  const rows = await db
    .select({ id: orders.id, orderNo: orders.orderNo })
    .from(orders)
    .where(inArray(orders.id, [...new Set(list.map((b) => b.orderId))]));
  const byId = new Map(rows.map((r) => [r.id, r.orderNo ?? undefined]));
  return list.map((b) => ({ ...b, orderNo: byId.get(b.orderId) }));
}

export async function listBillsDb(restaurantId: string): Promise<Bill[]> {
  const rows = await db
    .select()
    .from(bills)
    .where(eq(bills.restaurantId, restaurantId))
    .orderBy(desc(bills.createdAt));
  return withOrderNos(rows.map(toBill));
}

export async function getBillDb(restaurantId: string, billId: string): Promise<Bill | null> {
  const [row] = await db
    .select()
    .from(bills)
    .where(and(eq(bills.id, billId), eq(bills.restaurantId, restaurantId)));
  return row ? (await withOrderNos([toBill(row)]))[0] : null;
}

export async function getBillByOrderIdDb(
  restaurantId: string,
  orderId: string
): Promise<Bill | null> {
  const [row] = await db
    .select()
    .from(bills)
    .where(and(eq(bills.orderId, orderId), eq(bills.restaurantId, restaurantId)));
  return row ? toBill(row) : null;
}

/** All payments for the restaurant, oldest first, in the existing UI shape. */
export async function listPaymentsDb(restaurantId: string): Promise<Payment[]> {
  const rows = await db
    .select({ p: payments, b: { orderId: bills.orderId, tableId: bills.tableId } })
    .from(payments)
    .innerJoin(bills, eq(bills.id, payments.billId))
    .where(eq(payments.restaurantId, restaurantId))
    .orderBy(payments.createdAt);
  return rows.map((r) => toPayment(r.p, r.b));
}

export async function listRefundsDb(restaurantId: string): Promise<Refund[]> {
  const rows = await db
    .select()
    .from(refunds)
    .where(eq(refunds.restaurantId, restaurantId))
    .orderBy(refunds.createdAt);
  return rows.map(toRefund);
}

/** Payment summaries for many bills using two queries (no N+1). */
export async function getBillSummariesDb(
  restaurantId: string,
  billList: Bill[],
): Promise<Map<string, BillPaymentSummary>> {
  const payRows = await db.select().from(payments).where(eq(payments.restaurantId, restaurantId));
  const refRows = await db.select().from(refunds).where(eq(refunds.restaurantId, restaurantId));

  const result = new Map<string, BillPaymentSummary>();
  for (const bill of billList) {
    result.set(
      bill.id,
      buildSummary(
        bill,
        payRows.filter((p) => p.billId === bill.id),
        refRows.filter((r) => r.billId === bill.id),
      ),
    );
  }
  return result;
}

export async function getBillPaymentSummaryDb(
  restaurantId: string,
  billId: string
): Promise<BillPaymentSummary | null> {
  const bill = await getBillDb(restaurantId, billId);
  return bill ? summaryFor(db, bill) : null;
}

export async function isOrderPaidDb(restaurantId: string, orderId: string): Promise<boolean> {
  const bill = await getBillByOrderIdDb(restaurantId, orderId);
  return Boolean(bill?.paymentMethod && bill?.paidAt);
}

// ---- issue bill -----------------------------------------------------------

export async function issueBillDb(
  restaurantId: string,
  orderId: string,
  input: BillInput,
  actorUserId?: string,
  /**
   * The table device lets a customer ask for the bill while the order is still
   * with the kitchen. The bill is then issued without moving the order out of
   * the kitchen flow; it is marked "billed" when the payment settles.
   */
  opts: {
    allowBeforeServed?: boolean;
    /**
     * Apply the live offers (Offers & Promotions) as part of the bill's
     * discount. Used by the customer-device checkout; owner-issued bills keep
     * their manual discount only.
     */
    applyOffers?: boolean;
  } = {}
): Promise<IssueBillResult> {
  return db.transaction(async (tx): Promise<IssueBillResult> => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.restaurantId, restaurantId)))
      .for("update");

    if (!order) return { ok: false, reason: "not-found" };

    const [existing] = await tx.select().from(bills).where(eq(bills.orderId, order.id));
    if (existing) return { ok: false, reason: "already-billed", bill: toBill(existing) };

    if (order.status === "cancelled") {
      return { ok: false, reason: "not-found" };
    }
    if (order.status !== "served" && !opts.allowBeforeServed) {
      return { ok: false, reason: "not-served", status: order.status as OrderStatus };
    }

    const [table] = await tx
      .select({ id: restaurantTables.id })
      .from(restaurantTables)
      .where(
        and(
          eq(restaurantTables.id, order.tableId),
          eq(restaurantTables.restaurantId, restaurantId)
        )
      );
    if (!table) return { ok: false, reason: "table-mismatch" };

    const { gstPercent, serviceChargePercent, discountRupees } = input;
    const additionalTaxPercent = input.additionalTaxPercent ?? 0;

    if (
      !Number.isFinite(additionalTaxPercent) ||
      additionalTaxPercent < 0 ||
      additionalTaxPercent > RATE_LIMITS.additional
    ) {
      return { ok: false, reason: "invalid-gst" };
    }

    if (
      !Number.isFinite(gstPercent) ||
      gstPercent < 0 ||
      gstPercent > BILL_LIMITS.gstMaxPercent
    ) {
      return { ok: false, reason: "invalid-gst" };
    }
    if (
      !Number.isFinite(serviceChargePercent) ||
      serviceChargePercent < 0 ||
      serviceChargePercent > BILL_LIMITS.serviceChargeMaxPercent
    ) {
      return { ok: false, reason: "invalid-service-charge" };
    }
    if (!Number.isInteger(discountRupees) || discountRupees < 0) {
      return { ok: false, reason: "invalid-discount" };
    }

    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const subtotal = items.reduce((s, l) => s + (l.qty * l.pricePaise) / 100, 0);
    if (subtotal <= 0) return { ok: false, reason: "empty-order" };

    // One shared calculation (src/lib/bill-breakdown.ts) for preview and issue.
    const calc = computeBillBreakdown(
      items.map((l) => ({ qty: l.qty, priceRupees: l.pricePaise / 100 })),
      { gstPercent, additionalTaxPercent, serviceChargePercent }
    );
    const { gst, additionalTax, serviceCharge } = calc;
    if (discountRupees > calc.subtotal + gst + additionalTax + serviceCharge) {
      return { ok: false, reason: "discount-too-large" };
    }

    // Offers are an extra, automatic part of the discount (never more than the subtotal).
    const offerResult = opts.applyOffers
      ? computeOfferDiscounts(
          items.map((l) => ({
            itemId: l.menuItemId,
            category: l.categorySnapshot,
            qty: l.qty,
            priceRupees: l.pricePaise / 100,
          })),
          await loadOffersExec(tx),
          Date.now()
        )
      : { applied: [], totalRupees: 0 };
    const totalDiscount = Math.min(
      discountRupees + offerResult.totalRupees,
      calc.subtotal + gst + additionalTax + serviceCharge
    );
    const total = Math.max(0, calc.subtotal + gst + additionalTax + serviceCharge - totalDiscount);

    const now = new Date();
    const [created] = await tx
      .insert(bills)
      .values({
        id: randomUUID(),
        restaurantId,
        orderId: order.id,
        tableId: order.tableId,
        subtotalPaise: Math.round(subtotal * 100),
        gstPaise: gst * 100,
        discountPaise: totalDiscount * 100,
        serviceChargePaise: serviceCharge * 100,
        additionalTaxPaise: additionalTax * 100,
        gstPercent,
        additionalTaxPercent,
        serviceChargePercent,
        totalPaise: Math.round(total * 100),
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (opts.applyOffers) {
      // Written (even when empty) so a later extra round re-checks the offers.
      await writeBillOffers(tx, {
        billId: created.id,
        orderId: order.id,
        applied: offerResult.applied,
        totalRupees: offerResult.totalRupees,
        at: now.getTime(),
      });
    }

    if (order.status === "served") {
      await tx
        .update(orders)
        .set({ status: "billed", statusUpdatedAt: now, updatedAt: now })
        .where(eq(orders.id, order.id));

      await tx.insert(orderEvents).values({
        id: randomUUID(),
        restaurantId,
        orderId: order.id,
        fromStatus: "served",
        toStatus: "billed",
        actorUserId: actorUserId ?? null,
      });
    }

    return { ok: true, bill: toBill(created) };
  });
}

// ---- itemised receipt -----------------------------------------------------

export type { BillReceipt } from "./receipt";

/**
 * Itemised receipt for one bill, built only from stored rows (order items,
 * bill totals, payments), scoped to the restaurant.
 */
export async function getBillReceiptDb(
  restaurantId: string,
  billId: string
): Promise<BillReceipt | null> {
  const [bill] = await db
    .select()
    .from(bills)
    .where(and(eq(bills.id, billId), eq(bills.restaurantId, restaurantId)));
  if (!bill) return null;

  const [order] = await db.select().from(orders).where(eq(orders.id, bill.orderId));
  const [table] = await db
    .select()
    .from(restaurantTables)
    .where(eq(restaurantTables.id, bill.tableId));
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, bill.orderId));
  const payRows = await db.select().from(payments).where(eq(payments.billId, bill.id));

  return buildReceipt({
    bill: {
      id: bill.id,
      orderId: bill.orderId,
      subtotalPaise: bill.subtotalPaise,
      gstPaise: bill.gstPaise,
      discountPaise: bill.discountPaise,
      serviceChargePaise: bill.serviceChargePaise,
      additionalTaxPaise: bill.additionalTaxPaise,
      billNo: bill.billNo,
      orderNo: order?.orderNo ?? null,
      totalPaise: bill.totalPaise,
      paidAt: bill.paidAt,
      paymentMethod: bill.paymentMethod,
    },
    items: items.map((i) => ({
      code: i.code,
      nameSnapshot: i.nameSnapshot,
      qty: i.qty,
      pricePaise: i.pricePaise,
    })),
    payments: payRows.map((p) => ({
      method: p.method,
      amountPaise: p.amountPaise,
      transactionId: p.transactionId,
      createdAt: p.createdAt,
    })),
    tableLabel: table?.label ?? bill.tableId,
    orderPlacedAt: order?.createdAt ?? bill.createdAt,
  });
}

// ---- record payment -------------------------------------------------------

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export async function recordBillPaymentDb(
  restaurantId: string,
  billId: string,
  input: RecordPaymentInput
): Promise<RecordPaymentResult> {
  try {
    return await db.transaction(async (tx): Promise<RecordPaymentResult> => {
      const [row] = await tx
        .select()
        .from(bills)
        .where(and(eq(bills.id, billId), eq(bills.restaurantId, restaurantId)))
        .for("update");

      if (!row) return { ok: false, reason: "not-found" };

      const bill = toBill(row);

      // Idempotent replay: the bill row is locked above, so a repeated
      // submission (double click, retry, two tabs) with the same key waits
      // here, then returns the payment already recorded instead of paying again.
      const rawKey = input.idempotencyKey;
      const idempotencyKey =
        typeof rawKey === "string" && rawKey.trim() !== "" && rawKey.length <= 100
          ? rawKey.trim()
          : null;

      if (idempotencyKey !== null) {
        const [existing] = await tx
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.restaurantId, restaurantId),
              eq(payments.idempotencyKey, idempotencyKey)
            )
          );
        if (existing) {
          if (existing.billId !== bill.id) {
            return { ok: false, reason: "duplicate-reference" };
          }
          const summary = await summaryFor(tx, bill);
          const payment =
            summary.payments.find((p) => p.id === existing.id) ??
            summary.payments[summary.payments.length - 1];
          return { ok: true, bill, payment, settled: bill.paidAt !== null, summary };
        }
      }

      if (bill.paidAt !== null || bill.paymentMethod !== null) {
        return { ok: false, reason: "already-paid", bill };
      }

      const method = input.method;
      if (!isPaymentMethod(method)) return { ok: false, reason: "invalid-method" };

      const [order] = await tx.select().from(orders).where(eq(orders.id, bill.orderId));
      const [table] = await tx
        .select()
        .from(restaurantTables)
        .where(eq(restaurantTables.id, bill.tableId));
      if (!order || !table || order.tableId !== bill.tableId) {
        return { ok: false, reason: "table-mismatch" };
      }

      const amount = input.amountRupees;
      if (typeof amount !== "number" || !Number.isFinite(amount)) {
        return { ok: false, reason: "invalid-amount" };
      }

      const amountPaise = Math.round(amount * 100);
      if (Math.abs(amount * 100 - amountPaise) > 1e-6) {
        return { ok: false, reason: "invalid-amount" };
      }

      const before = await summaryFor(tx, bill);
      const remainingPaise = Math.round(before.remainingRupees * 100);
      const billTotalPaise = Math.round(bill.totalRupees * 100);

      if (billTotalPaise === 0) {
        if (amountPaise !== 0) return { ok: false, reason: "invalid-amount" };
      } else {
        if (amountPaise < 1) return { ok: false, reason: "invalid-amount" };
        if (amountPaise > remainingPaise) {
          return { ok: false, reason: "overpayment", remainingRupees: before.remainingRupees };
        }
      }

      const rawReference = input.transactionId;
      if (rawReference !== undefined && rawReference !== null && typeof rawReference !== "string") {
        return { ok: false, reason: "invalid-reference" };
      }
      const trimmed = typeof rawReference === "string" ? rawReference.trim() : "";
      const reference = trimmed === "" ? null : trimmed;

      if (reference === null) {
        if (amountPaise > 0 && METHODS_REQUIRING_REFERENCE.includes(method)) {
          return { ok: false, reason: "missing-reference" };
        }
      } else {
        if (!TRANSACTION_ID_PATTERN.test(reference)) {
          return { ok: false, reason: "invalid-reference" };
        }
        const allRefs = await tx
          .select({ t: payments.transactionId })
          .from(payments)
          .where(eq(payments.restaurantId, restaurantId));
        const lower = reference.toLowerCase();
        if (allRefs.some((r) => r.t !== null && r.t.toLowerCase() === lower)) {
          return { ok: false, reason: "duplicate-reference" };
        }
      }

      const now = new Date();
      await tx.insert(payments).values({
        id: randomUUID(),
        restaurantId,
        billId: bill.id,
        method,
        amountPaise,
        status: "paid",
        transactionId: reference,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
      });

      const after = await summaryFor(tx, bill);
      const paidPaiseAfter = after.payments.reduce(
        (s, p) => s + Math.round(p.amountRupees * 100),
        0,
      );
      const settled = paidPaiseAfter >= billTotalPaise;
      let finalBill = bill;

      if (settled) {
        const totals: Record<PaymentMethod, number> = { cash: 0, qr: 0 };
        let last: PaymentMethod = method;
        for (const p of after.payments) {
          totals[p.method] += p.amountRupees;
          last = p.method;
        }
        let winner: PaymentMethod = last;
        for (const m of PAYMENT_METHODS) if (totals[m] > totals[winner]) winner = m;

        const [updated] = await tx
          .update(bills)
          .set({ paymentMethod: winner, paidAt: now, updatedAt: now })
          .where(eq(bills.id, bill.id))
          .returning();
        finalBill = toBill(updated);

        // A settled bill closes its order (covers bills issued before serving).
        if (order.status !== "billed" && order.status !== "cancelled") {
          await tx
            .update(orders)
            .set({ status: "billed", statusUpdatedAt: now, updatedAt: now })
            .where(eq(orders.id, order.id));
          await tx.insert(orderEvents).values({
            id: randomUUID(),
            restaurantId,
            orderId: order.id,
            fromStatus: order.status,
            toStatus: "billed",
          });
        }

        // Release the table only when nothing else is active on it.
        const active = await tx
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.tableId, bill.tableId),
              notInArray(orders.status, ["billed", "cancelled"])
            )
          )
          .orderBy(desc(orders.createdAt));
        const otherUnsettled = await tx
          .select({ id: bills.id })
          .from(bills)
          .where(and(eq(bills.tableId, bill.tableId), ne(bills.id, bill.id)));
        const unsettled = await Promise.all(
          otherUnsettled.map(async (b) => {
            const [r] = await tx.select({ p: bills.paidAt }).from(bills).where(eq(bills.id, b.id));
            return r?.p === null;
          })
        );

        if (active.length === 0 && !unsettled.some(Boolean)) {
          await tx
            .update(restaurantTables)
            .set({ status: "available", currentOrderId: null, updatedAt: now })
            .where(eq(restaurantTables.id, bill.tableId));
        } else if (active.length > 0) {
          await tx
            .update(restaurantTables)
            .set({ currentOrderId: active[0].id, updatedAt: now })
            .where(eq(restaurantTables.id, bill.tableId));
        }
      }

      const summary = await summaryFor(tx, finalBill);
      const payment = summary.payments[summary.payments.length - 1];
      return { ok: true, bill: finalBill, payment, settled, summary };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: "duplicate-reference" };
    throw err;
  }
}

// ---- refunds --------------------------------------------------------------

export async function refundPaymentDb(
  restaurantId: string,
  paymentId: string,
  amountRupees: unknown,
  reason: unknown
): Promise<RefundResult> {
  return db.transaction(async (tx): Promise<RefundResult> => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.restaurantId, restaurantId)))
      .for("update");

    const [billRow] = payment
      ? await tx.select().from(bills).where(eq(bills.id, payment.billId))
      : [];

    if (!payment || !billRow) return { ok: false, reason: "not-found" };

    if (typeof amountRupees !== "number" || !Number.isInteger(amountRupees) || amountRupees < 1) {
      return { ok: false, reason: "invalid-amount" };
    }

    const cleanReason = typeof reason === "string" ? reason.trim() : "";
    if (cleanReason.length < 3 || cleanReason.length > 200) {
      return { ok: false, reason: "invalid-reason" };
    }

    const prior = await tx.select().from(refunds).where(eq(refunds.paymentId, payment.id));
    const alreadyRefundedPaise = prior.reduce((s, r) => s + r.amountPaise, 0);
    const refundablePaise = payment.amountPaise - alreadyRefundedPaise;

    if (amountRupees * 100 > refundablePaise) {
      return { ok: false, reason: "exceeds-paid", refundableRupees: refundablePaise / 100 };
    }

    const [created] = await tx
      .insert(refunds)
      .values({
        id: randomUUID(),
        restaurantId,
        paymentId: payment.id,
        billId: billRow.id,
        amountPaise: amountRupees * 100,
        reason: cleanReason,
      })
      .returning();

    return {
      ok: true,
      refund: toRefund(created),
      summary: await summaryFor(tx, toBill(billRow)),
    };
  });
}

// ---- daily collection -----------------------------------------------------

function dayKey(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: RESTAURANT_TIME_ZONE });
}

export async function getDailyCollectionDb(
  restaurantId: string,
  now: number = Date.now()
): Promise<DailyCollection> {
  const since = new Date(now - 48 * 60 * 60 * 1000);
  const today = dayKey(now);

  const payRows = await db
    .select()
    .from(payments)
    .where(and(eq(payments.restaurantId, restaurantId), gte(payments.createdAt, since)));
  const refRows = await db
    .select()
    .from(refunds)
    .where(and(eq(refunds.restaurantId, restaurantId), gte(refunds.createdAt, since)));

  const byMethod: Record<PaymentMethod, number> = { cash: 0, qr: 0 };
  let paymentCount = 0;
  for (const p of payRows) {
    if (p.amountPaise > 0 && dayKey(p.createdAt.getTime()) === today) {
      byMethod[p.method] += p.amountPaise / 100;
      paymentCount += 1;
    }
  }

  let refundedRupees = 0;
  for (const r of refRows) {
    if (dayKey(r.createdAt.getTime()) === today) refundedRupees += r.amountPaise / 100;
  }

  const grossRupees = byMethod.cash + byMethod.qr;
  return {
    dateKey: today,
    byMethod,
    grossRupees,
    refundedRupees,
    netRupees: grossRupees - refundedRupees,
    paymentCount,
  };
}
// ---- keep an unpaid bill in step with its order ---------------------------

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Recomputes the totals of an UNPAID, un-part-paid bill after more items were
 * added to its order. Uses the rates frozen on the bill when it was issued
 * (never today's settings), so tax is not recalculated retroactively. A bill
 * that is paid, or has any payment, is never touched.
 */
export async function recomputeUnpaidBillTx(tx: Tx, orderId: string): Promise<void> {
  const [bill] = await tx.select().from(bills).where(eq(bills.orderId, orderId)).for("update");
  if (!bill || bill.paidAt !== null) return;

  const paid = await tx.select({ id: payments.id }).from(payments).where(eq(payments.billId, bill.id));
  if (paid.length > 0) return;

  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const subtotalPaise = items.reduce((s, l) => s + l.qty * l.pricePaise, 0);

  // Legacy bills (issued before rates were stored) fall back to their effective rates.
  const ratio = (paise: number) =>
    bill.subtotalPaise > 0 ? Math.round((paise / bill.subtotalPaise) * 10000) / 100 : 0;

  // A customer-device bill carries its offers: re-check them against every round,
  // swapping only the offer part of the discount (loyalty / manual parts stay).
  let discountRupees = bill.discountPaise / 100;
  const offerRecord = await readBillOffers(tx, bill.id);
  let nextOffers: Awaited<ReturnType<typeof computeOfferDiscounts>> | null = null;
  if (offerRecord) {
    nextOffers = computeOfferDiscounts(
      items.map((l) => ({
        itemId: l.menuItemId,
        category: l.categorySnapshot,
        qty: l.qty,
        priceRupees: l.pricePaise / 100,
      })),
      await loadOffersExec(tx),
      Date.now()
    );
    discountRupees = Math.max(0, discountRupees - offerRecord.totalRupees) + nextOffers.totalRupees;
  }

  const calc = computeBillBreakdown(
    items.map((l) => ({ qty: l.qty, priceRupees: l.pricePaise / 100 })),
    {
      gstPercent: bill.gstPercent ?? ratio(bill.gstPaise),
      additionalTaxPercent: bill.additionalTaxPercent ?? ratio(bill.additionalTaxPaise),
      serviceChargePercent: bill.serviceChargePercent ?? ratio(bill.serviceChargePaise),
    },
    discountRupees
  );

  if (offerRecord && nextOffers) {
    await writeBillOffers(tx, {
      ...offerRecord,
      applied: nextOffers.applied,
      totalRupees: nextOffers.totalRupees,
      at: Date.now(),
    });
  }

  await tx
    .update(bills)
    .set({
      subtotalPaise: Math.round(subtotalPaise),
      gstPaise: calc.gst * 100,
      additionalTaxPaise: calc.additionalTax * 100,
      serviceChargePaise: calc.serviceCharge * 100,
      discountPaise: calc.discount * 100,
      totalPaise: calc.total * 100,
      updatedAt: new Date(),
    })
    .where(eq(bills.id, bill.id));
}
