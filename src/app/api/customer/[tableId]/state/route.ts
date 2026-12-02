import { NextResponse } from "next/server";
import { getCustomerSnapshot } from "@/server/modules/customer/snapshot";
import { DEVICE_TOKEN_HEADER, verifyBoundDeviceToken } from "@/server/modules/devices/pairing";
import { recordAuditLog } from "@/server/modules/tenant/context";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ tableId: string }> }) {
  const { tableId } = await ctx.params;
  const cleanTableId = tableId.trim();
  const deviceToken = req.headers.get(DEVICE_TOKEN_HEADER);

  try {
    let targetRestaurantId: string | undefined;

    if (deviceToken && deviceToken.trim().length > 0) {
      const bound = await verifyBoundDeviceToken(deviceToken, cleanTableId);
      if (!bound.ok) {
        return NextResponse.json({ error: bound.error }, { status: bound.status });
      }
      targetRestaurantId = bound.restaurantId;
    }

    const snapshot = await getCustomerSnapshot(cleanTableId, targetRestaurantId);
    if (!snapshot) {
      await recordAuditLog({
        restaurantId: targetRestaurantId ?? null,
        action: "customer_state.table_not_found",
        targetType: "table",
        targetId: cleanTableId,
        outcome: "deny",
      });
      return new NextResponse("Table not found", { status: 404 });
    }

    return NextResponse.json(snapshot, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[customer:state] failed", error);
    return new NextResponse("Unavailable", { status: 503 });
  }
}