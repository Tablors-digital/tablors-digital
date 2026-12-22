import "server-only";
import { redirect } from "next/navigation";
import { getDemoSession } from "@/server/modules/auth/session";
import { getPotsPinVerified } from "@/server/modules/auth/pots-session";
import { potsBusinessId } from "./business-scope";
import { ensurePotsRuntime } from "./runtime";

export async function getOwnerPotsRuntime() {
  const session = await getDemoSession();
  if (!session || session.role !== "owner" || !session.restaurantId) redirect("/login");
  if (!(await getPotsPinVerified())) redirect("/owner/pots-pin");
  return ensurePotsRuntime(potsBusinessId(session.restaurantId));
}
