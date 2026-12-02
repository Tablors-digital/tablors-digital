import { NextResponse } from "next/server";
import { resolveCustomerJoinTarget } from "@/server/modules/onboarding/get-started";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Invalid restaurant or table reference." },
      { status: 400 },
    );
  }

  const result = await resolveCustomerJoinTarget({
    restaurantCode: String(body.restaurantCode ?? ""),
    tableId: String(body.tableId ?? ""),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    redirectUrl: `/customer/${encodeURIComponent(result.tableId)}`,
  });
}