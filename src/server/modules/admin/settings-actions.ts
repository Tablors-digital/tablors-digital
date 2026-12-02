"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDemoSession } from "@/server/modules/auth/session";
import {
  ADMIN_SETTINGS_COOKIE,
  DEFAULT_ADMIN_SETTINGS,
  type AdminSettingsData,
  type AdminSettingsState,
} from "./settings-constants";

export async function getAdminSettings(): Promise<AdminSettingsData> {
  const session = await getDemoSession();
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_SETTINGS_COOKIE)?.value;

  let parsed: Partial<AdminSettingsData> = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Partial<AdminSettingsData>;
    } catch {
      parsed = {};
    }
  }

  return {
    displayName: parsed.displayName || session?.name || DEFAULT_ADMIN_SETTINGS.displayName,
    email: parsed.email || session?.email || DEFAULT_ADMIN_SETTINGS.email,
    supportEmail: parsed.supportEmail || DEFAULT_ADMIN_SETTINGS.supportEmail,
    logoDataUrl: typeof parsed.logoDataUrl === "string" ? parsed.logoDataUrl : "",
  };
}

export async function saveAdminSettingsAction(
  _prevState: AdminSettingsState,
  formData: FormData,
): Promise<AdminSettingsState> {
  const session = await getDemoSession();
  if (!session) redirect("/login");
  if (session.role !== "admin") {
    redirect("/owner");
  }

  const displayName = String(formData.get("displayName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const supportEmail = String(formData.get("supportEmail") ?? "").trim();
  const logoDataUrl = String(formData.get("logoDataUrl") ?? "").trim();

  if (displayName.length < 2) {
    return { status: "error", message: "Admin name must be at least 2 characters." };
  }
  if (!email.includes("@")) {
    return { status: "error", message: "Please enter a valid admin email address." };
  }
  if (!supportEmail.includes("@")) {
    return { status: "error", message: "Please enter a valid support email address." };
  }
  if (
    logoDataUrl &&
    (!logoDataUrl.startsWith("data:image/") || logoDataUrl.length > 350_000)
  ) {
    return {
      status: "error",
      message: "Logo must be a valid image under 250 KB.",
    };
  }

  const nextValues: AdminSettingsData = {
    displayName,
    email,
    supportEmail,
    logoDataUrl,
  };

  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SETTINGS_COOKIE, JSON.stringify(nextValues), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  revalidatePath("/admin");
  revalidatePath("/admin/settings");

  return {
    status: "success",
    message: "Admin profile saved.",
    values: nextValues,
  };
}