import { NextResponse } from "next/server";
import { registerNewRestaurant } from "@/server/modules/onboarding/get-started";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Invalid request payload." }, { status: 400 });
  }

  const result = await registerNewRestaurant({
    restaurantName: String(body.restaurantName ?? ""),
    ownerName: String(body.ownerName ?? ""),
    email: String(body.email ?? ""),
    phone: String(body.phone ?? ""),
    password: String(body.password ?? ""),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    restaurantId: result.restaurantId,
    joinCode: result.joinCode,
    userId: result.userId,
  });
}