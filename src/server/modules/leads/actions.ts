"use server";

import { headers } from "next/headers";
import { demoRequestSchema } from "./schema";
import { checkRateLimit } from "./rate-limit";
import { recordLeadDb } from "@/server/modules/data/devices-db";
import { sendMail } from "@/server/modules/auth/mailer";

export type SubmitDemoRequestState =
  | { status: "idle" }
  | { status: "success" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> }
  | { status: "rate_limited"; message: string };

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function sendLeadNotifications(lead: {
  restaurantName: string;
  fullName: string;
  phone: string;
  email?: string;
  city?: string;
  tableCount: number;
  restaurantType?: string;
}) {
  const notifyTo =
    process.env.DEMO_NOTIFY_EMAIL ||
    process.env.DEMO_TO_EMAIL ||
    "tablor.digital@gmail.com";

  const summaryLines = [
    `New Tablor's Demo Request`,
    ``,
    `• Name: ${lead.fullName}`,
    `• Restaurant: ${lead.restaurantName}`,
    `• Phone / WhatsApp: ${lead.phone}`,
    `• Number of tables: ${lead.tableCount}`,
    ...(lead.restaurantType && lead.restaurantType !== "Other"
      ? [`• Venue type: ${lead.restaurantType}`]
      : []),
    ...(lead.city ? [`• City: ${lead.city}`] : []),
    ...(lead.email ? [`• Email: ${lead.email}`] : []),
  ];
  const textBody = summaryLines.join("\n");

  // sendMail tries Resend first and falls back to Gmail SMTP, so a lead
  // notification still arrives while the Resend domain is unverified.
  await sendMail({
    to: notifyTo,
    subject: `Demo Request: ${lead.restaurantName} (${lead.fullName})`,
    text: textBody,
    html: `
      <div style="font-family:sans-serif;max-width:520px;padding:20px;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="margin:0 0 12px;color:#111827;">New Demo Request — Tablor's</h2>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:6px 0;color:#6b7280;">Full Name</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(lead.fullName)}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Restaurant</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(lead.restaurantName)}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Phone / WhatsApp</td><td style="padding:6px 0;font-weight:600;"><a href="https://wa.me/${lead.phone.replace(/\D/g, "")}">${escapeHtml(lead.phone)}</a></td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Tables</td><td style="padding:6px 0;font-weight:600;">${lead.tableCount}</td></tr>
          ${lead.restaurantType && lead.restaurantType !== "Other" ? `<tr><td style="padding:6px 0;color:#6b7280;">Venue Type</td><td style="padding:6px 0;">${escapeHtml(lead.restaurantType)}</td></tr>` : ""}
        </table>
      </div>
    `,
  });

  const waPhone = process.env.CALLMEBOT_PHONE;
  const waKey = process.env.CALLMEBOT_API_KEY;
  if (waPhone && waKey) {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(waPhone)}&text=${encodeURIComponent(textBody)}&apikey=${encodeURIComponent(waKey)}`;
    await fetch(url).catch((err) => console.error("[leads] WhatsApp webhook error:", err));
  }
}

export async function submitDemoRequest(
  _prevState: SubmitDemoRequestState,
  formData: FormData,
): Promise<SubmitDemoRequestState> {
  const headerList = await headers();
  const forwardedFor = headerList.get("x-forwarded-for");
  const clientKey = forwardedFor?.split(",")[0]?.trim() ?? "local-dev";

  const rateLimit = checkRateLimit(`demo-request:${clientKey}`);
  if (!rateLimit.allowed) {
    return {
      status: "rate_limited",
      message: "Too many requests from this connection. Please try again later.",
    };
  }

  const raw = {
    restaurantName: formData.get("restaurantName"),
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    email: formData.get("email") ?? "",
    city: formData.get("city") ?? "",
    tableCount: formData.get("tableCount"),
    restaurantType: formData.get("restaurantType") ?? "",
    message: formData.get("message") ?? "",
    consent: formData.get("consent") === "on",
    companyWebsite: formData.get("companyWebsite") ?? "",
  };

  const parsed = demoRequestSchema.safeParse(raw);

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (typeof field === "string" && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      fieldErrors,
    };
  }

  if (parsed.data.companyWebsite) {
    return { status: "success" };
  }

  // 1) Save the lead so it shows in /admin, even if the email fails later.
  let saved = false;
  try {
    await recordLeadDb({
      restaurantName: parsed.data.restaurantName,
      ownerName: parsed.data.fullName,
      phone: parsed.data.phone,
      email: parsed.data.email,
      city: parsed.data.city,
      tableCount: parsed.data.tableCount,
      restaurantType: parsed.data.restaurantType,
    });
    saved = true;
  } catch (err) {
    console.error("[leads] Failed to save lead to database:", err);
  }

  // 2) Notify by email (Resend, then Gmail fallback).
  let notified = false;
  try {
    await sendLeadNotifications(parsed.data);
    notified = true;
  } catch (err) {
    console.error("[leads] Failed to send email notification:", err);
  }

  // Only show an error if the lead was lost completely.
  if (!saved && !notified) {
    return {
      status: "error",
      message: "Something went wrong. Please try again in a moment.",
    };
  }

  console.info("[leads] demo request received", {
    restaurantName: parsed.data.restaurantName,
    city: parsed.data.city,
    restaurantType: parsed.data.restaurantType,
    tableCount: parsed.data.tableCount,
    saved,
    notified,
  });

  return { status: "success" };
}