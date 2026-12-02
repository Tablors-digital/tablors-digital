import { NextResponse } from "next/server";
import { getDbSession } from "@/server/modules/auth/session";
import { getNotificationFeed, markNotificationsRead } from "@/server/modules/notifications/feed";
import { getNotificationById, listFor, setStatus } from "@/server/modules/notifications/store";
import { acknowledgeWaiterDb } from "@/server/modules/orders/waiter";
import { recordAuditLog, runWithTenantScope } from "@/server/modules/tenant/context";
import "@/server/modules/notifications/connect";

export const dynamic = "force-dynamic";

function isOwnerOrManager(role: string | undefined): boolean {
  const normalized = (role ?? "").toLowerCase();
  return normalized === "owner" || normalized === "manager";
}

export async function GET() {
  const session = await getDbSession();
  if (!session) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  if (!isOwnerOrManager(session.role)) {
    await recordAuditLog({
      restaurantId: session.restaurantId,
      actorUserId: session.userId ?? null,
      actorRole: session.role,
      action: "owner_notifications.read_forbidden",
      outcome: "deny",
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const restaurantId = session.restaurantId;
  const feed = await runWithTenantScope(
    { restaurantId, actorUserId: session.userId, actorRole: session.role },
    () => getNotificationFeed(restaurantId),
  );

  return NextResponse.json(
    {
      connected: feed.connected,
      unread: feed.unread,
      items: feed.items.map((n) => ({
        ...n,
        at: n.at.toISOString(),
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const session = await getDbSession();
  if (!session) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  if (!isOwnerOrManager(session.role)) {
    await recordAuditLog({
      restaurantId: session.restaurantId,
      actorUserId: session.userId ?? null,
      actorRole: session.role,
      action: "owner_notifications.mutate_forbidden",
      outcome: "deny",
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  const restaurantId = session.restaurantId;
  const body = (await req.json().catch(() => ({}))) as {
    ids?: unknown;
    all?: unknown;
    acknowledge?: unknown;
  };

  if (typeof body.acknowledge === "string") {
    const n = await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      () => getNotificationById(body.acknowledge as string, restaurantId),
    );
    if (!n) return new NextResponse("Not found", { status: 404 });

    if (n.type === "WAITER_CALL" && n.tableId) {
      await runWithTenantScope(
        { restaurantId, actorUserId: session.userId, actorRole: session.role },
        () => acknowledgeWaiterDb(restaurantId, n.tableId!, session.role),
      );
    }

    await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      () => setStatus(n.id, "owner", "acknowledged", restaurantId),
    );
    return NextResponse.json({ ok: true });
  }

  if (body.all === true) {
    await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      async () => {
        await markNotificationsRead("all", restaurantId);
        const items = await listFor("owner", null, restaurantId);
        for (const item of items) {
          if (item.status === "unread") {
            await setStatus(item.id, "owner", "read", restaurantId);
          }
        }
      },
    );
    return NextResponse.json({ ok: true });
  }

  if (Array.isArray(body.ids)) {
    const ids = body.ids.filter((id): id is string => typeof id === "string").slice(0, 100);
    await runWithTenantScope(
      { restaurantId, actorUserId: session.userId, actorRole: session.role },
      async () => {
        await markNotificationsRead(ids, restaurantId);
        const items = await listFor("owner", null, restaurantId);
        for (const item of items) {
          if (item.status === "unread" && ids.includes(item.id)) {
            await setStatus(item.id, "owner", "read", restaurantId);
          }
        }
      },
    );
    return NextResponse.json({ ok: true });
  }

  return new NextResponse("Bad request", { status: 400 });
}