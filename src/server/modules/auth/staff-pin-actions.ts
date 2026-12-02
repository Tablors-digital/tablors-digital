"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hasPermission } from "./permissions";
import { armingCookieOptions, mintArmingToken } from "./pin-session";
import { getDemoSession } from "./session";
import {
  checkStaffPin,
  isValidPinFormat,
  setCustomStaffPin,
  STAFF_PIN_COOKIE,
} from "./staff-pin";
import { verifySessionAccountPassword } from "./verify-owner-password";

export type StaffPinState =
  | { status: "idle" }
  | { status: "error"; message: string };

export async function verifyStaffPin(
  _prevState: StaffPinState,
  formData: FormData,
): Promise<StaffPinState> {
  const session = await getDemoSession();
  if (!session || !hasPermission(session.role, "staff")) redirect("/login");

  const pin = String(formData.get("pin") ?? "");
  if (!(await checkStaffPin(pin, session.restaurantId))) {
    return { status: "error", message: "Incorrect PIN. Please try again." };
  }

  const cookieStore = await cookies();
  // Long arming window; PinSessionGuard shortens it to the 10s idle window once the page is on screen.
  cookieStore.set(STAFF_PIN_COOKIE, mintArmingToken("staff"), armingCookieOptions());

  redirect("/owner/staff");
}

export async function resetStaffPin(
  _prevState: StaffPinState,
  formData: FormData,
): Promise<StaffPinState> {
  const session = await getDemoSession();
  if (!session || !hasPermission(session.role, "staff")) redirect("/login");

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

  await setCustomStaffPin(session.restaurantId, newPin);

  const cookieStore = await cookies();
  cookieStore.set(STAFF_PIN_COOKIE, mintArmingToken("staff"), armingCookieOptions());

  redirect("/owner/staff");
}

/** Lets the owner lock the Staff page again straight away. */
export async function lockStaffPage() {
  const cookieStore = await cookies();
  cookieStore.delete(STAFF_PIN_COOKIE);
  redirect("/owner/staff-pin");
}