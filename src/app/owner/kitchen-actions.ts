"use server";

import { getDbSession } from "@/server/modules/auth/session";
import { resetKitchenPassword } from "@/server/modules/owner/kitchen-account";

export type KitchenResetState = { ok: boolean; message: string } | null;

export async function resetKitchenPasswordAction(
  _prev: KitchenResetState,
  formData: FormData,
): Promise<KitchenResetState> {
  // DB session only: demo-cookie sessions have no userId and no real kitchen account.
  const session = await getDbSession();
  if (!session || String(session.role) !== "owner" || !session.restaurantId || !session.userId) {
    return { ok: false, message: "You are not allowed to do this." };
  }

  return resetKitchenPassword({
    restaurantId: session.restaurantId, // always from the session, never from the form
    actorUserId: session.userId,
    newPassword: String(formData.get("newPassword") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
}