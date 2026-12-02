"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasPermission } from "./permissions";
import { armingCookieOptions, mintArmingToken } from "./pin-session";
import { getDemoSession } from "./session";
import {
  checkPotsPin,
  isValidPinFormat,
  POTS_PIN_COOKIE,
  setCustomPotsPin,
} from "./pots-pin";
import { verifySessionAccountPassword } from "./verify-owner-password";

export type PotsPinState =
  | { status: "idle" }
  | { status: "error"; message: string };

export async function verifyPotsPin(
  _prevState: PotsPinState,
  formData: FormData,
): Promise<PotsPinState> {
  const session = await getDemoSession();
  if (!session || !hasPermission(session.role, "pots")) redirect("/login");

  const pin = String(formData.get("pin") ?? "");
  if (!(await checkPotsPin(pin, session.restaurantId))) {
    return { status: "error", message: "Incorrect PIN. Please try again." };
  }

  const cookieStore = await cookies();
  cookieStore.set(POTS_PIN_COOKIE, mintArmingToken("pots"), armingCookieOptions());

  redirect("/owner/pots");
}

export async function resetPotsPin(
  _prevState: PotsPinState,
  formData: FormData,
): Promise<PotsPinState> {
  const session = await getDemoSession();
  if (!session || !hasPermission(session.role, "pots")) redirect("/login");

  const accountPassword = String(formData.get("accountPassword") ?? "");
  const newPin = String(formData.get("newPin") ?? "").trim();
  const confirmPin = String(formData.get("confirmPin") ?? "").trim();

  if (!isValidPinFormat(newPin)) {
    return { status: "error", message: "New PIN must be 4 to 6 digits (numbers only)." };
  }

  if (newPin !== confirmPin) {
    return { status: "error", message: "New PIN and confirmation PIN do not match." };
  }

  const passwordOk = await verifySessionAccountPassword(session, accountPassword);
  if (!passwordOk) {
    return {
      status: "error",
      message: "Incorrect account password. Please verify your login password.",
    };
  }

  await setCustomPotsPin(session.restaurantId, newPin);

  const cookieStore = await cookies();
  cookieStore.set(POTS_PIN_COOKIE, mintArmingToken("pots"), armingCookieOptions());

  redirect("/owner/pots");
}

/** Lets the owner lock Financial Pots again straight away. */
export async function lockPotsPage() {
  const cookieStore = await cookies();
  cookieStore.delete(POTS_PIN_COOKIE);
  redirect("/owner/pots-pin");
}