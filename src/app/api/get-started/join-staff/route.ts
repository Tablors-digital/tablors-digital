import { NextResponse } from "next/server";
import { joinRestaurantWithInvite } from "@/server/modules/onboarding/get-started";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Could not verify restaurant code or invitation." },
      { status: 400 },
    );
  }

  const result = await joinRestaurantWithInvite({
    restaurantCodeOrId: String(body.restaurantCodeOrId ?? ""),
    inviteCode: String(body.inviteCode ?? ""),
    name: String(body.name ?? ""),
    email: String(body.email ?? ""),
    password: String(body.password ?? ""),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, restaurantId: result.restaurantId, userId: result.userId });
}