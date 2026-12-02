import Link from "next/link";
import { TablorLogo } from "@/components/brand/tablor-logo";
import { isResetTokenValid } from "@/server/modules/auth/password-reset";
import { ResetForm } from "./reset-form";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const valid = await isResetTokenValid(token);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-surface-0)] px-4 sm:px-6">
      <div className="w-full max-w-sm rounded-[var(--radius-brand)] border border-[var(--color-border)] bg-[var(--color-surface-1)] p-4 sm:p-8">
        <TablorLogo size="lg" href="/" priority />
        <h1 className="mt-4 text-xl text-[var(--color-text-primary)]">Choose a new password</h1>
        {valid ? (
          <ResetForm token={token} />
        ) : (
          <div className="mt-4 space-y-3 text-sm">
            <p role="alert" className="text-[var(--color-danger)]">This reset link is invalid or has expired.</p>
            <Link href="/forgot-password" className="text-[var(--color-text-secondary)] underline">Request a new link</Link>
          </div>
        )}
      </div>
    </div>
  );
}
