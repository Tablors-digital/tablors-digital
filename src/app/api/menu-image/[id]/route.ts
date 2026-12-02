import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { menuItems } from "@/server/db/schema";
import { getMenuImageDb } from "@/server/modules/data/menu-db";
import { recordAuditLog, runWithTenantScope } from "@/server/modules/tenant/context";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const url = new URL(request.url);
  const queryRestaurantId = url.searchParams.get("r")?.trim();
  const colonIdx = id.indexOf(":");
  const prefixedRestaurantId = colonIdx > 0 ? id.slice(0, colonIdx) : "";
  const imageId = prefixedRestaurantId && !queryRestaurantId ? id.slice(colonIdx + 1) : id;

  let restaurantId = queryRestaurantId || prefixedRestaurantId || "";
  if (!restaurantId) {
    const [ownerRow] = await db
      .select({ restaurantId: menuItems.restaurantId })
      .from(menuItems)
      .where(eq(menuItems.id, imageId))
      .limit(1);
    restaurantId = ownerRow?.restaurantId ?? "";
  }

  if (!restaurantId) {
    return new Response("Not found", { status: 404 });
  }

  const image = await runWithTenantScope({ restaurantId }, () =>
    getMenuImageDb(restaurantId, imageId),
  );

  if (!image) {
    await recordAuditLog({
      restaurantId,
      action: "menu_image.not_found",
      targetType: "menu_item",
      targetId: imageId,
      outcome: "deny",
    });
    return new Response("Not found", { status: 404 });
  }

  return new Response(image.bytes as BodyInit, {
    headers: {
      "Content-Type": image.mime,
      "Content-Length": String(image.bytes.byteLength),
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}