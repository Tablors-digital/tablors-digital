"use server";

import { headers } from "next/headers";
import { completePasswordReset, requestPasswordReset } from "./password-reset";

export type ResetState = { status: "idle" } | { status: "ok" | "error"; message: string };

async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

export async function requestResetAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const identifier = String(formData.get("identifier") ?? formData.get("email") ?? "");
  const res = await requestPasswordReset(identifier, await clientKey());
  return { status: res.ok ? "ok" : "error", message: res.message };
}

export async function completeResetAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password !== confirm) return { status: "error", message: "Passwords do not match." };
  const res = await completePasswordReset(token, password);
  return { status: res.ok ? "ok" : "error", message: res.message };
}