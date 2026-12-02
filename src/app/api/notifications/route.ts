import { NextResponse } from "next/server";
import { getDbSession } from "@/server/modules/auth/session";
import { deleteNotification, listFor, setStatus } from "@/server/modules/notifications/store";
import { runWithTenantScope } from "@/server/modules/tenant/context";
import type { Status } from "@/server/modules/notifications/types";

export const dynamic = "force-dynamic";

const STATUSES = ["unread", "read", "acknowledged", "resolved"];

export async function GET(req: Request) {
  const session = await getDbSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });

  const type = new URL(req.url).searchParams.get("type");
  const rows = await runWithTenantScope(
    { restaurantId: session.restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => listFor(session.role, type, session.restaurantId),
  );

  return NextResponse.json(rows, {
    headers: { "cache-control": "no-store" },
  });
}

export async function DELETE(req: Request) {
  const session = await getDbSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof body.id !== "string" || body.id === "") {
    return new NextResponse("Bad request", { status: 400 });
  }

  const ok = await runWithTenantScope(
    { restaurantId: session.restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => deleteNotification(body.id as string, session.role, session.restaurantId),
  );
  if (!ok) return new NextResponse("Not found", { status: 404 });

  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const session = await getDbSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    id?: unknown;
    status?: unknown;
  };

  if (
    typeof body.id !== "string" ||
    typeof body.status !== "string" ||
    !STATUSES.includes(body.status)
  ) {
    return new NextResponse("Bad request", { status: 400 });
  }

  const ok = await runWithTenantScope(
    { restaurantId: session.restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => setStatus(body.id as string, session.role, body.status as Status, session.restaurantId),
  );
  if (!ok) return new NextResponse("Not found", { status: 404 });

  return NextResponse.json({ ok: true });
}