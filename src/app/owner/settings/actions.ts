"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasPermission } from "@/server/modules/auth/permissions";
import { getDemoSession } from "@/server/modules/auth/session";
import { saveSettings } from "@/server/modules/demo-store/settings";

export type SettingsActionResult =
  | { ok: true }
  | { ok: false; error: string };

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time");

const GST = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const schema = z.object({
  name: z.string().trim().min(2, "Restaurant name is required").max(100),

  logoDataUrl: z
    .string()
    .max(3_000_000, "Logo file is too large")
    .regex(
      /^data:image\/(png|jpeg|webp);base64,/,
      "Logo must be PNG, JPG or WebP",
    )
    .nullable(),

  address: z.string().trim().max(300),

  gstNumber: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (value) => value === "" || GST.test(value),
      "Enter a valid 15-character GST number",
    ),

  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || /^\+?[0-9][0-9\s-]{6,18}$/.test(value),
      "Enter a valid phone number",
    ),

  email: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      "Enter a valid email",
    ),

  openingTime: time,
  closingTime: time,

  // Same ceilings the billing engine enforces, so a saved value is never silently ignored.
  gstRatePercent: z.number().min(0, "GST must be between 0 and 28%").max(28, "GST must be between 0 and 28%"),
  serviceChargePercent: z.number().min(0, "Service charge must be between 0 and 20%").max(20, "Service charge must be between 0 and 20%"),
  additionalTaxPercent: z.number().min(0, "Additional tax must be between 0 and 28%").max(28, "Additional tax must be between 0 and 28%"),
  additionalTaxLabel: z.string().trim().min(1, "Enter a name for the additional tax").max(30),
  pricesIncludeTax: z.boolean(),

  currency: z.enum(["INR", "USD", "EUR", "GBP", "AED"]),
  language: z.enum(["en", "hi", "te"]),

  printer: z.object({
    enabled: z.boolean(),
    paperWidthMm: z.union([z.literal(58), z.literal(80)]),
    autoPrintOnPayment: z.boolean(),
  }),

  kitchen: z.object({
    autoAcceptOrders: z.boolean(),
    defaultPrepMinutes: z.number().int().min(1).max(180),
    soundAlerts: z.boolean(),
  }),

  payment: z
    .object({
      cash: z.boolean(),
      qr: z.boolean(),
    })
    .refine(
      (payment) => payment.cash || payment.qr,
      "Enable at least one payment method",
    ),
});

export async function saveSettingsAction(
  input: unknown,
): Promise<SettingsActionResult> {
  const session = await getDemoSession();

  if (!session || !hasPermission(session.role, "settings")) {
    return {
      ok: false,
      error: "Only the owner can change restaurant settings.",
    };
  }

  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }

  await saveSettings(session.restaurantId, parsed.data);
  revalidatePath("/owner", "layout");
  revalidatePath("/owner/settings");

  return { ok: true };
}