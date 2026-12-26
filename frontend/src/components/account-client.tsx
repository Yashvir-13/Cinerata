"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Check } from "lucide-react";

import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { api } from "@/lib/api";
import { formatDepartment } from "@/lib/format";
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

  const summaryQuery = useQuery({
    queryKey: ["account-summary"],
    queryFn: ({ signal }) => api.getAccountSummary(user!.accessToken, signal),
    enabled: Boolean(user?.accessToken),
    staleTime: 30_000,
  });

  React.useEffect(() => {
    if (user?.displayName) {
      setDisplayName(user.displayName);
    }
  }, [user?.displayName]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[980px] px-5 py-16 sm:px-8">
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
  const summary = summaryQuery.data;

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
    <div className="mx-auto max-w-[980px] px-5 pt-10 pb-24 sm:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
            <span className="border border-hairline px-2 py-0.5 text-ink">{user.role}</span>
            {user.verifiedPersonId && (
              <Link
                href={`/people/${encodeURIComponent(user.verifiedPersonId)}`}
                className="text-accent underline underline-offset-4 hover:opacity-80"
              >
                Verified filmmaker profile →
              </Link>
            )}
          </div>
          <h1 className="font-display text-[clamp(2rem,3.6vw,2.75rem)] font-medium tracking-[-0.03em] text-ink">
            Account
          </h1>
          <p className="mt-1 text-sm text-muted">{user.email}</p>
        </div>

        <div className="flex flex-wrap gap-3">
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
      </header>

      {/* Private stats dashboard */}
      {summary && (
        <section className="mb-10 border-b border-hairline pb-10">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-ink">
              {summary.analytics_scope === "all"
                ? "Publication stats (private)"
                : "Your stats (private)"}
            </h2>
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted tabular-nums">
              {summary.note_counts.published} published · {summary.note_counts.in_review} in review ·{" "}
              {summary.note_counts.draft} drafts
            </span>
          </div>

          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            {[
              ["Views", summary.analytics_totals.views],
              ["Saves", summary.analytics_totals.saves],
              ["Source clicks", summary.analytics_totals.source_clicks],
              ["Reads finished", summary.analytics_totals.reads_completed],
            ].map(([label, val]) => (
              <div key={String(label)} className="border-t border-hairline pt-3">
                <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                  {label}
                </p>
                <p className="mt-1 font-display text-3xl font-medium text-ink tabular-nums">
                  {val}
                </p>
              </div>
            ))}
          </div>

          {summary.note_stats.length > 0 && (
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-hairline text-left font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    <th className="py-2 pr-4 font-normal">Note</th>
                    <th className="px-3 py-2 text-right font-normal">Views</th>
                    <th className="px-3 py-2 text-right font-normal">Saves</th>
                    <th className="px-3 py-2 text-right font-normal">Clicks</th>
                    <th className="py-2 pl-3 text-right font-normal">Reads</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {summary.note_stats.slice(0, 12).map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-4">
                        <Link
                          href={`/notes/${encodeURIComponent(row.slug)}`}
                          className="font-medium text-ink hover:text-accent"
                        >
                          {row.title}
                        </Link>
                        <span className="ml-2 text-xs text-muted">{row.film_title}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-ink">
                        {row.views}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-ink">
                        {row.saves}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-ink">
                        {row.source_clicks}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums text-ink">
                        {row.reads_completed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Saved notes + quiet study progress */}
      {summary && (
        <div className="mb-10 grid grid-cols-1 gap-10 border-b border-hairline pb-10 md:grid-cols-12">
          <section className="md:col-span-7">
            <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Saved Notes ({summary.saved_notes.length})
            </h2>
            {summary.saved_notes.length === 0 ? (
              <p className="text-sm text-muted">
                No saved notes yet. Click <strong>Save</strong> on any Scene Note to keep it here.
              </p>
            ) : (
              <ul className="divide-y divide-hairline border-t border-b border-hairline">
                {summary.saved_notes.map((item) => (
                  <li key={item.id} className="py-3">
                    <Link
                      href={`/notes/${encodeURIComponent(item.slug)}`}
                      className="font-display text-lg font-medium text-ink hover:text-accent"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                      {item.film_title}
                      {item.film_year ? ` (${item.film_year})` : ""} ·{" "}
                      {formatDepartment(item.department)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="md:col-span-5">
            <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.08em] text-ink">
              Study Log ({summary.studied_count})
            </h2>
            {summary.study_progress.length === 0 ? (
              <p className="text-sm text-muted">
                Mark notes as studied while reading to track what you have covered privately.
              </p>
            ) : (
              <ul className="space-y-4">
                {summary.study_progress.map((row) => {
                  const pct = row.total > 0 ? Math.round((row.studied / row.total) * 100) : 0;
                  return (
                    <li key={row.department}>
                      <div className="mb-1.5 flex items-baseline justify-between font-mono text-[11px] uppercase tracking-[0.07em] tabular-nums">
                        <span className="text-ink">{formatDepartment(row.department)}</span>
                        <span className="text-muted">
                          {row.studied} of {row.total}
                        </span>
                      </div>
                      <div className="h-[2px] w-full bg-hairline">
                        <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      <div className="max-w-[680px] space-y-8">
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
