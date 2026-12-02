import "server-only";

import nodemailer from "nodemailer";
import { Resend } from "resend";

export type MailMessage = { to: string; subject: string; text: string; html: string };

async function sendViaResend(msg: MailMessage, key: string): Promise<void> {
  const from =
    process.env.AUTH_FROM_EMAIL ||
    process.env.RESEND_FROM_EMAIL ||
    "Tablor's <onboarding@resend.dev>";
  const { error } = await new Resend(key).emails.send({
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
  if (error) throw new Error(`Resend error: ${error.message}`);
}

async function sendViaGmail(msg: MailMessage, user: string, pass: string): Promise<void> {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
  // Gmail can only send as the authenticated account, so don't reuse AUTH_FROM_EMAIL here.
  await transporter.sendMail({
    from: `Tablor's <${user}>`,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
}

/**
 * Order: Resend -> Gmail SMTP -> (dev only) console log.
 * If Resend is configured but fails (e.g. domain not verified) and Gmail is
 * configured, Gmail is used as the fallback. In production with nothing
 * working, it throws.
 */
export async function sendMail(msg: MailMessage): Promise<void> {
  const resendKey = process.env.RESEND_API_KEY;
  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;
  const hasGmail = Boolean(gmailUser && gmailPass);

  let resendError: unknown = null;

  if (resendKey) {
    try {
      await sendViaResend(msg, resendKey);
      return;
    } catch (err) {
      resendError = err;
      console.error("[mail] Resend failed:", err instanceof Error ? err.message : err);
      if (!hasGmail && process.env.NODE_ENV === "production") throw err;
    }
  }

  if (hasGmail) {
    await sendViaGmail(msg, gmailUser!, gmailPass!);
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("No mail provider configured (set RESEND_API_KEY or GMAIL_USER + GMAIL_APP_PASSWORD).");
  }

  console.warn(
    `[mail:dev] ${resendError ? "Resend failed and no Gmail fallback is set" : "NO MAIL PROVIDER CONFIGURED"} - nothing was emailed. The message is printed below; copy the link from here.`,
  );
  console.info(`[mail:dev] To: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}`);
}

export function appBaseUrl(): string {
  const explicit = process.env.APP_BASE_URL || process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}