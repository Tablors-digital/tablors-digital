export type AdminSettingsData = {
  displayName: string;
  email: string;
  supportEmail: string;
  logoDataUrl: string;
};

export type AdminSettingsState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; message: string; values: AdminSettingsData };

export const ADMIN_SETTINGS_COOKIE = "tablors_admin_settings";

export const DEFAULT_ADMIN_SETTINGS: AdminSettingsData = {
  displayName: "Super Admin",
  email: "admin@tablors.in",
  supportEmail: "support@tablors.in",
  logoDataUrl: "",
};