"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Check } from "lucide-react";

import { useAuth } from "./auth-provider";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/submit";
  return raw;
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, configured, signIn, signUp } = useAuth();

  const initialMode =
    searchParams.get("mode") === "create" ? "create" : "signin";
  const nextPath = safeNextPath(searchParams.get("next"));

  const [mode, setMode] = React.useState<"signin" | "create">(initialMode);
  const [displayName, setDisplayName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);

  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError("Enter both your email address and password to continue.");
      return;
    }
    if (mode === "create" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!configured) {
      setError(
        "Supabase Auth is not configured in frontend/.env.local yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then restart the frontend."
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signin") {
        await signIn(cleanEmail, password);
        router.push(nextPath);
      } else {
        const res = await signUp(cleanEmail, password, displayName);
        if (res.needsConfirmation) {
          setSuccess("Check your email to confirm your account, then sign in.");
          setPassword("");
        } else {
          router.push(nextPath);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not complete your request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1120px] px-5 py-12 sm:px-8 sm:py-16 lg:px-12">
      <header className="mb-10 border-b border-hairline pb-8">
        <div className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
          Account Access · /Login
        </div>
        <h1
          tabIndex={-1}
          className="font-display text-[clamp(2rem,4vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-ink outline-none"
        >
          Sign in to contribute to Cinerata.
        </h1>
      </header>

      {user ? (
        <section className="max-w-[560px] border border-hairline bg-mat p-8">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.08em] text-verified-ink">
            Signed In · Role: {user.role.toUpperCase()}
          </p>
          <h2 className="mb-3 font-display text-3xl font-medium text-ink">
            {user.displayName || user.email}
          </h2>
          <p className="mb-6 text-sm text-muted">
            You are signed in as {user.email}.
          </p>
          <div className="flex flex-wrap gap-4">
            <Link
              href={nextPath}
              className="bg-accent px-6 py-3 font-mono text-xs uppercase tracking-[0.08em] text-on-accent hover:opacity-90"
            >
              Go to Submit
            </Link>
            <Link
              href="/"
              className="border border-ink px-6 py-3 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-ink hover:text-bg"
            >
              Browse Notes
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-12 items-start gap-10 lg:gap-12">
          {/* Editorial Monograph Auth Card */}
          <section className="col-span-12 border border-hairline bg-mat p-6 sm:p-8 lg:col-span-7">
            <Tabs
              value={mode}
              onValueChange={(value) => {
                setMode(value as "signin" | "create");
                setError(null);
                setSuccess(null);
              }}
              className="mb-7"
            >
              <TabsList className="grid-cols-2">
                <TabsTrigger value="signin">Sign In</TabsTrigger>
                <TabsTrigger value="create">Create Account</TabsTrigger>
              </TabsList>
            </Tabs>

            {!configured && (
              <div className="mb-6 border border-check bg-check-bg px-4 py-3 text-xs leading-relaxed text-check-ink">
                <strong className="font-mono uppercase tracking-[0.06em]">
                  Auth setup note:
                </strong>{" "}
                Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to{" "}
                <code>frontend/.env.local</code> to connect live Supabase sign-in.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-2.5 border border-danger bg-danger-bg px-4 py-3 text-sm text-danger-ink"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div
                role="status"
                className="mb-6 flex items-start gap-2.5 border border-verified bg-verified-bg px-4 py-3 text-sm text-verified-ink"
              >
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{success}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {mode === "create" && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="mb-2 block font-mono text-xs uppercase tracking-[0.08em] text-muted"
                  >
                    Display Name (Optional)
                  </label>
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="e.g. Devon Reyes"
                    className="w-full border border-hairline bg-surface-bright px-3.5 py-3 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-2 block font-mono text-xs uppercase tracking-[0.08em] text-muted"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@production.org"
                  className="w-full border border-hairline bg-surface-bright px-3.5 py-3 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="font-mono text-xs uppercase tracking-[0.08em] text-muted"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="font-mono text-xs uppercase tracking-[0.08em] text-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={mode === "create" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === "create" ? "At least 8 characters" : "Enter password"}
                  className="w-full border border-hairline bg-surface-bright px-3.5 py-3 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-accent py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-on-accent transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? mode === "create"
                      ? "Creating account..."
                      : "Signing in..."
                    : mode === "create"
                      ? "Create account"
                      : "Sign in"}
                </button>
              </div>
            </form>

            <p className="mt-6 border-t border-hairline pt-6 text-sm leading-relaxed text-muted">
              Browsing and the Guide are open to everyone. Sign in to upload stills, draft a Scene Note, or review submissions.
            </p>
          </section>

          {/* Quiet Hairline Role Key Column */}
          <aside className="col-span-12 lg:col-span-5 lg:border-l lg:border-hairline lg:pl-10">
            <div className="border-b border-hairline pb-4 font-mono text-xs uppercase tracking-[0.08em] text-muted">
              Account Roles
            </div>

            <dl className="divide-y divide-hairline border-b border-hairline">
              <div className="py-5">
                <dt className="mb-1.5 flex items-center justify-between font-mono text-xs uppercase tracking-[0.08em]">
                  <span className="text-ink">01 / Reader</span>
                  <span className="text-muted">Open</span>
                </dt>
                <dd className="text-sm leading-relaxed text-muted">
                  Browse all Scene Notes, filter by department or budget, and read the Guide without an account.
                </dd>
              </div>

              <div className="py-5">
                <dt className="mb-1.5 flex items-center justify-between font-mono text-xs uppercase tracking-[0.08em]">
                  <span className="text-ink">02 / Filmmaker &amp; Crew</span>
                  <span className="text-muted">Signed In</span>
                </dt>
                <dd className="text-sm leading-relaxed text-muted">
                  Upload Before/After stills, short clips, and production drafts. Submissions enter the queue for verification.
                </dd>
              </div>

              <div className="py-5">
                <dt className="mb-1.5 flex items-center justify-between font-mono text-xs uppercase tracking-[0.08em]">
                  <span className="text-ink">03 / Curator</span>
                  <span className="text-accent">Reviewer</span>
                </dt>
                <dd className="text-sm leading-relaxed text-muted">
                  Check speaker quotes against the original interview or film, confirm timestamps, and approve notes for publication.
                </dd>
              </div>
            </dl>

            <p className="mt-5 text-sm leading-relaxed text-muted">
              Publishing any Scene Note requires curator review so every quote and timestamp stays tied to a real source.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
