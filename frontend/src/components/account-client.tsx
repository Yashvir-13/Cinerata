"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check } from "lucide-react";

import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { getSupabaseClient } from "@/lib/supabase";

export function AccountClient() {
  const router = useRouter();
  const { user, loading, configured, updatePassword, signOut } = useAuth();

  const [displayName, setDisplayName] = React.useState("");
  const [profileMessage, setProfileMessage] = React.useState<string | null>(null);
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [passwordMessage, setPasswordMessage] = React.useState<string | null>(null);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [savingPassword, setSavingPassword] = React.useState(false);

  React.useEffect(() => {
    if (user?.displayName) {
      setDisplayName(user.displayName);
    }
  }, [user?.displayName]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[760px] px-5 py-16 sm:px-8">
        <div className="editorial-skeleton mb-6 h-10 w-52" />
        <div className="editorial-skeleton h-64 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-[460px] px-5 py-16 sm:py-24">
        <section className="border border-hairline bg-mat p-7">
          <h1 className="mb-3 font-display text-3xl font-medium text-ink">
            Sign in to manage your account
          </h1>
          <Button asChild variant="accent">
            <Link href="/login?next=/account">Sign in</Link>
          </Button>
        </section>
      </div>
    );
  }

  const isCurator = user.role === "curator" || user.role === "admin";

  const handleSaveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileMessage(null);
    setProfileError(null);
    if (!configured) {
      setProfileError("Account updates are not configured in this environment.");
      return;
    }
    setSavingProfile(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.updateUser({
        data: { display_name: displayName.trim() },
      });
      if (error) throw new Error(error.message);
      setProfileMessage("Display name updated.");
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Could not update display name."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordMessage(null);
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password updated.");
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Could not update password."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.push("/");
  };

  return (
    <div className="mx-auto max-w-[760px] px-5 pt-10 pb-24 sm:px-8">
      <header className="mb-8 border-b border-hairline pb-6">
        <h1 className="font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium tracking-[-0.03em] text-ink">
          Account
        </h1>
        <p className="mt-1 text-sm text-muted">{user.email}</p>
      </header>

      <div className="mb-8 flex flex-wrap gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href="/drafts">My Drafts</Link>
        </Button>
        {isCurator && (
          <Button asChild variant="outline" size="sm">
            <Link href="/review">Review Queue</Link>
          </Button>
        )}
        <Button asChild variant="accent" size="sm">
          <Link href="/submit">Submit a Note</Link>
        </Button>
      </div>

      <div className="space-y-8">
        <section className="border border-hairline bg-mat p-6">
          <h2 className="mb-4 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
            Profile
          </h2>

          {profileError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 border border-danger bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{profileError}</span>
            </div>
          )}
          {profileMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 border border-verified bg-verified-bg px-3.5 py-2.5 text-sm text-verified-ink"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{profileMessage}</span>
            </div>
          )}

          <form onSubmit={handleSaveName} className="space-y-4">
            <div>
              <label
                htmlFor="account-display-name"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                Display name
              </label>
              <input
                id="account-display-name"
                name="display_name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                className="min-h-11 w-full border border-hairline bg-surface-bright px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
              />
            </div>
            <Button type="submit" variant="outline" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save name"}
            </Button>
          </form>
        </section>

        <section className="border border-hairline bg-mat p-6">
          <h2 className="mb-4 border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.08em] text-ink">
            Change password
          </h2>

          {passwordError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 border border-danger bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{passwordError}</span>
            </div>
          )}
          {passwordMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 border border-verified bg-verified-bg px-3.5 py-2.5 text-sm text-verified-ink"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{passwordMessage}</span>
            </div>
          )}

          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div>
              <label
                htmlFor="account-new-password"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                New password
              </label>
              <input
                id="account-new-password"
                name="new_password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                placeholder="At least 8 characters"
                className="min-h-11 w-full border border-hairline bg-surface-bright px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="account-confirm-password"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                Confirm new password
              </label>
              <input
                id="account-confirm-password"
                name="confirm_password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="min-h-11 w-full border border-hairline bg-surface-bright px-3.5 py-2 text-base text-ink focus:border-ink focus:outline-none sm:text-sm"
              />
            </div>

            <Button type="submit" variant="outline" disabled={savingPassword}>
              {savingPassword ? "Updating..." : "Update password"}
            </Button>
          </form>
        </section>

        <div className="border-t border-hairline pt-6">
          <Button type="button" variant="outline" onClick={() => void handleSignOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
