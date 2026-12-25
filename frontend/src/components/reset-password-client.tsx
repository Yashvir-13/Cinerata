"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check } from "lucide-react";

import { useAuth } from "./auth-provider";
import { BrandMark } from "./brand-mark";

export function ResetPasswordClient() {
  const router = useRouter();
  const { updatePassword, configured } = useAuth();

  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!configured) {
      setError("Password reset is not configured in this environment.");
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your password. Open the reset link from your email again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[440px] px-5 py-14 sm:px-6 sm:py-20">
      <section className="border border-hairline bg-mat p-6 sm:p-8">
        <div className="mb-6 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <BrandMark />
            <span className="font-display text-xl font-medium tracking-[-0.02em] text-ink">
              Cinerata
            </span>
          </div>
          <h1
            tabIndex={-1}
            className="font-display text-[1.95rem] font-medium leading-[1.12] tracking-[-0.025em] text-ink outline-none"
          >
            Set a new password
          </h1>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 border border-danger bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {done ? (
          <div className="space-y-5">
            <div
              role="status"
              className="flex items-start gap-2.5 border border-verified bg-verified-bg px-3.5 py-3 text-sm text-verified-ink"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Your password has been updated.</span>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => router.push("/")}
                className="bg-accent px-5 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-on-accent hover:opacity-90 cursor-pointer"
              >
                Browse notes
              </button>
              <Link
                href="/login"
                className="border border-ink px-5 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-ink hover:text-bg"
              >
                Sign in
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="reset-password"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                New password
              </label>
              <input
                id="reset-password"
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="reset-password-confirm"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                Confirm new password
              </label>
              <input
                id="reset-password-confirm"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter new password"
                className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-accent py-3 font-mono text-xs uppercase tracking-[0.08em] text-on-accent transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Updating..." : "Update password"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
