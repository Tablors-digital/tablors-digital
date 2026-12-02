import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getDemoSession } from "@/server/modules/auth/session";
import { getAdminSettings } from "@/server/modules/admin/settings-actions";
import { AdminSettingsForm } from "./admin-settings-form";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await getDemoSession();
  if (!session) redirect("/login");
  if (session.role !== "admin") {
    redirect("/owner");
  }

  const initialValues = await getAdminSettings();

  return (
    <div className="min-h-screen bg-black text-zinc-100">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 rounded text-sm text-zinc-400 transition hover:text-[#d7fe3b]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Admin Console
        </Link>

        <header className="mt-5 rounded-xl border border-zinc-800 bg-zinc-950 p-6 sm:p-8">
          
          <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
            Admin Settings
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Update your admin profile, onboarding defaults, and platform governance preferences.
          </p>
        </header>

        <div className="mt-6">
          <AdminSettingsForm
            initialValues={initialValues}
            sessionMeta={{ role: session.role, restaurantId: session.restaurantId }}
          />
        </div>
      </div>
    </div>
  );
}