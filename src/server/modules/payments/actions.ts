"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { reverseLoyaltyForRefundDb } from "@/server/modules/loyalty-db/db-loyalty";
import { getDbSession } from "@/server/modules/auth/session";
import {
  recordBillPaymentDb,
  refundPaymentDb,
} from "@/server/modules/billing/db-billing";
import { notifyPaymentReceived } from "@/server/modules/notifications/events";
import {
  onBillPaymentConfirmed,
  onPaymentRefunded,
} from "@/server/modules/financial-pots/payment-hook";
import { recordAuditLog, runWithTenantScope } from "@/server/modules/tenant/context";

async function requireOwnerSession() {
  const session = await getDbSession();
  if (!session || session.role !== "owner" || !session.restaurantId) {
    return null;
  }
  return session;
}

function revalidatePaymentSurfaces(): void {
  revalidatePath("/owner/payments");
  revalidatePath("/owner/billing");
  revalidatePath("/owner/tables");
  revalidatePath("/owner");
}

function back(code: string, billId?: string): never {
  const params = new URLSearchParams({ notice: code });

  if (billId) params.set("bill", billId);

  redirect(`/owner/payments?${params.toString()}`);
}

function readText(formData: FormData, key: string): string {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim() : "";
}

function readNumber(formData: FormData, key: string): number | null {
  const raw = readText(formData, key);
  if (raw === "") return null;

  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function paymentFailureCode(reason: string): string {
  switch (reason) {
    case "not-found":
      return "missing-bill";
    case "already-paid":
      return "already-paid";
    case "invalid-method":
      return "invalid-method";
    case "invalid-amount":
      return "invalid-amount";
    case "overpayment":
      return "overpayment";
    case "missing-reference":
      return "missing-reference";
    case "invalid-reference":
      return "invalid-reference";
    case "duplicate-reference":
      return "duplicate-reference";
    case "table-mismatch":
      return "table-missing";
    default:
      return "invalid";
  }
}

function refundFailureCode(reason: string): string {
  switch (reason) {
    case "not-found":
      return "missing-payment";
    case "invalid-amount":
      return "refund-invalid-amount";
    case "invalid-reason":
      return "refund-invalid-reason";
    case "exceeds-paid":
      return "refund-exceeds";
    default:
      return "invalid";
  }
}

export async function recordPaymentAction(
  formData: FormData,
): Promise<void> {
  const session = await requireOwnerSession();
  if (!session) return back("forbidden");

  const billId = readText(formData, "billId");
  if (!billId) return back("invalid");

  // Server-side allowlist: reject UPI, Card, and all unknown methods.
  const method = readText(formData, "method");
  if (method !== "cash" && method !== "qr") {
    return back("invalid-method", billId);
  }

  const amount = readNumber(formData, "amountRupees");
  if (amount === null) return back("invalid-amount", billId);

  const restaurantId = session.restaurantId;
  let result;

  try {
    result = await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      () =>
        recordBillPaymentDb(restaurantId, billId, {
          method,
          amountRupees: amount,
          transactionId: formData.get("transactionId"),
          idempotencyKey: formData.get("idempotencyKey"),
        }),
    );
  } catch (err) {
    console.error("recordPaymentAction failed", err);
    return back("invalid", billId);
  }

  revalidatePaymentSurfaces();

  if (!result.ok) {
    return back(paymentFailureCode(result.reason), billId);
  }

  await recordAuditLog({
    restaurantId,
    actorUserId: session.userId ?? null,
    actorRole: session.role,
    action: "payment.recorded",
    targetType: "bill",
    targetId: billId,
    metadata: { method, amountRupees: amount, settled: result.settled },
  });

  if (result.settled) {
    await notifyPaymentReceived({
      tableId: result.bill.tableId,
      orderId: result.bill.orderId,
      billId: result.bill.id,
      amountRupees: result.bill.totalRupees,
      restaurantId,
    });
  }

  if (
    result.settled &&
    result.bill.paymentMethod !== null &&
    result.bill.totalRupees > 0
  ) {
    try {
      await onBillPaymentConfirmed(
        result.bill.id,
        result.bill.paymentMethod,
      );
    } catch (error) {
      console.error("Payment hook failed for bill", result.bill.id, error);
    }
  }

  return back(result.settled ? "paid" : "partial", result.bill.id);
}

export async function refundPaymentAction(
  formData: FormData,
): Promise<void> {
  const session = await requireOwnerSession();
  if (!session) return back("forbidden");

  const paymentId = readText(formData, "paymentId");
  if (!paymentId) return back("invalid");

  const amount = readNumber(formData, "amountRupees");
  if (amount === null) return back("refund-invalid-amount");

  const reason = readText(formData, "reason");
  const restaurantId = session.restaurantId;
  let result;

  try {
    result = await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      () => refundPaymentDb(restaurantId, paymentId, amount, reason),
    );
  } catch (err) {
    console.error("refundPaymentAction failed", err);
    return back("invalid");
  }

  revalidatePaymentSurfaces();

  if (!result.ok) {
    return back(refundFailureCode(result.reason));
  }

  await recordAuditLog({
    restaurantId,
    actorUserId: session.userId ?? null,
    actorRole: session.role,
    action: "payment.refunded",
    targetType: "payment",
    targetId: paymentId,
    metadata: { amountRupees: amount, reason },
  });

  try {
    await reverseLoyaltyForRefundDb(restaurantId, result.refund.billId);
  } catch (error) {
    console.error("Loyalty reversal failed for payment", paymentId, error);
  }

  try {
    await onPaymentRefunded({
      refundId: result.refund.id,
      paymentId,
      billId: result.refund.billId,
      amountRupees: result.refund.amountRupees,
      reason: result.refund.reason,
      actorId: session.userId ?? "owner",
      stepUpVerified: true,
    });
  } catch (error) {
    console.error("Refund hook failed for payment", paymentId, error);
  }

  return back("refunded", result.refund.billId);
}