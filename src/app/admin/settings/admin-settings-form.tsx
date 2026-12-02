"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, RotateCcw } from "lucide-react";
import { saveAdminSettingsAction } from "@/server/modules/admin/settings-actions";
import {
  DEFAULT_ADMIN_SETTINGS,
  type AdminSettingsData,
  type AdminSettingsState,
} from "@/server/modules/admin/settings-constants";

const inputCls =
  "w-full rounded-lg border border-zinc-800 bg-black px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition focus:border-[#d7fe3b] focus:outline-none";
const labelCls = "mb-1.5 block text-xs text-zinc-400";

export function AdminSettingsForm({
  initialValues,
  sessionMeta,
  onSaved,
}: {
  initialValues: AdminSettingsData;
  sessionMeta: { role: string; restaurantId: string };
  onSaved?: (values: AdminSettingsData) => void;
}) {
  const initialState: AdminSettingsState = { status: "idle" };
  const [state, formAction, isPending] = useActionState(saveAdminSettingsAction, initialState);

  const [savedValues, setSavedValues] = useState<AdminSettingsData>(initialValues);
  const [prevInitialValues, setPrevInitialValues] = useState<AdminSettingsData>(initialValues);
  const [handledSuccessState, setHandledSuccessState] = useState<AdminSettingsState | null>(null);
  const [displayName, setDisplayName] = useState(initialValues.displayName);
  const [email, setEmail] = useState(initialValues.email);
  const [supportEmail, setSupportEmail] = useState(initialValues.supportEmail);
  const [logoDataUrl, setLogoDataUrl] = useState(initialValues.logoDataUrl ?? "");
  const [logoError, setLogoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (prevInitialValues !== initialValues) {
    setPrevInitialValues(initialValues);
    setSavedValues(initialValues);
    setDisplayName(initialValues.displayName);
    setEmail(initialValues.email);
    setSupportEmail(initialValues.supportEmail);
    setLogoDataUrl(initialValues.logoDataUrl ?? "");
  }

  if (state.status === "success" && handledSuccessState !== state) {
    setHandledSuccessState(state);
    setSavedValues(state.values);
    setDisplayName(state.values.displayName);
    setEmail(state.values.email);
    setSupportEmail(state.values.supportEmail);
    setLogoDataUrl(state.values.logoDataUrl ?? "");
  }

  useEffect(() => {
    if (state.status === "success") {
      onSaved?.(state.values);
    }
  }, [state, onSaved]);

  const isDirty =
    displayName.trim() !== savedValues.displayName ||
    email.trim() !== savedValues.email ||
    supportEmail.trim() !== savedValues.supportEmail ||
    logoDataUrl !== (savedValues.logoDataUrl ?? "");

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    setLogoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setLogoError("Please choose a PNG, JPG, or WebP image.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/webp", 0.85);
        setLogoDataUrl(compressed);
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  }

  function handleResetDefaults() {
    setDisplayName(DEFAULT_ADMIN_SETTINGS.displayName);
    setEmail(DEFAULT_ADMIN_SETTINGS.email);
    setSupportEmail(DEFAULT_ADMIN_SETTINGS.supportEmail);
    setLogoDataUrl("");
    setLogoError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="logoDataUrl" value={logoDataUrl} />

      <section className="rounded-xl border border-zinc-800 bg-zinc-950 p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">Admin profile</h3>
          <span className="rounded-full border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#d7fe3b]">
            {sessionMeta.role}
          </span>
        </div>

        {/* Profile banner preview */}
        <div className="mt-4 flex items-center gap-4 rounded-xl border border-zinc-800/80 bg-black/60 p-4">
          {logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoDataUrl}
              alt="Admin logo"
              className="h-12 w-20 shrink-0 rounded-lg border border-zinc-800 bg-black object-contain p-1"
            />
          ) : (
            <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-[#d7fe3b] font-serif text-lg font-bold tracking-tight text-black">
              tablor&apos;s
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-100">
              {displayName || "Super Admin"}
            </div>
            <div className="truncate text-xs text-zinc-400">
              {email || "No admin email set"}
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="displayName" className={labelCls}>
              Admin name
            </label>
            <input
              id="displayName"
              name="displayName"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Super Admin"
              className={inputCls}
            />
          </div>

          <div>
            <span className={labelCls}>Logo (PNG, JPG, WebP)</span>
            <div className="flex items-center gap-3">
              {logoDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoDataUrl}
                  alt="Logo preview"
                  className="h-10 w-16 shrink-0 rounded-lg border border-zinc-800 bg-black object-contain p-1"
                />
              ) : (
                <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-lg bg-[#d7fe3b] font-serif text-sm font-bold text-black">
                  tablor&apos;s
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-lg border border-[#d7fe3b]/40 bg-[#d7fe3b]/10 px-3.5 py-2 text-xs font-semibold text-[#d7fe3b] transition hover:bg-[#d7fe3b]/20"
              >
                Change logo
              </button>

              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoDataUrl("");
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="cursor-pointer rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white"
                >
                  Remove
                </button>
              )}
            </div>
            {logoError && <p className="mt-1.5 text-xs text-red-400">{logoError}</p>}
          </div>

          <div>
            <label htmlFor="email" className={labelCls}>
              Admin email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@tablors.in"
              className={inputCls}
            />
          </div>

          <div>
            <label htmlFor="supportEmail" className={labelCls}>
              Tenant onboarding &amp; support email
            </label>
            <input
              id="supportEmail"
              name="supportEmail"
              type="email"
              required
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="support@tablors.in"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {state.status === "error" && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {state.message}
        </div>
      )}

      {state.status === "success" && !isDirty && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[#d7fe3b]/35 bg-[#d7fe3b]/10 px-4 py-3 text-sm text-[#d7fe3b]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset to defaults
        </button>

        <button
          type="submit"
          disabled={isPending || (!isDirty && state.status === "success")}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#d7fe3b] px-5 py-2.5 text-sm font-semibold text-black shadow-[0_0_20px_rgba(215,254,59,0.22)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? (
            "Saving..."
          ) : !isDirty && state.status === "success" ? (
            <>
              <Check className="h-4 w-4" />
              Saved
            </>
          ) : (
            "Save settings"
          )}
        </button>
      </div>
    </form>
  );
}