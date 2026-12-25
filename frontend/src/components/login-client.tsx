"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Check } from "lucide-react";

import { useAuth } from "./auth-provider";
import { BrandMark } from "./brand-mark";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { isGoogleAuthEnabled } from "@/lib/supabase";

type AuthMode = "signin" | "create" | "forgot";

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, configured, signIn, signUp, signInWithGoogle, requestPasswordReset } =
    useAuth();

  const googleEnabled = isGoogleAuthEnabled();
  const initialMode: AuthMode =
    searchParams.get("mode") === "create"
      ? "create"
      : searchParams.get("mode") === "forgot"
        ? "forgot"
        : "signin";
  const nextPath = safeNextPath(searchParams.get("next"));

  const [mode, setMode] = React.useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);

  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const clearMessages = () => {
    setError(null);
    setSuccess(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    clearMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Enter your email address to continue.");
      return;
    }

    if (mode !== "forgot" && !password) {
      setError("Enter both your email address and password to continue.");
      return;
    }

    if (mode === "create") {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    if (!configured) {
      setError(
        "Sign-in is not configured in this environment yet. Try again once Supabase Auth is connected."
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "forgot") {
        await requestPasswordReset(cleanEmail);
        setSuccess(
          "If an account exists for that email, we sent a password reset link. Check your inbox."
        );
      } else if (mode === "signin") {
        await signIn(cleanEmail, password);
        router.push(nextPath);
      } else {
        const res = await signUp(cleanEmail, password, displayName);
        if (res.needsConfirmation) {
          setSuccess("Check your email to confirm your account, then sign in.");
          setPassword("");
          setConfirmPassword("");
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

  const handleGoogleSignIn = async () => {
    clearMessages();
    setSubmitting(true);
    try {
      await signInWithGoogle(nextPath);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start Google sign-in right now."
      );
      setSubmitting(false);
    }
  };

  if (user) {
    return (
      <div className="mx-auto max-w-[440px] px-5 py-16 sm:px-6 sm:py-24">
        <section className="border border-hairline bg-mat p-7 sm:p-8">
          <div className="mb-5 flex items-center gap-2">
            <BrandMark />
            <span className="font-display text-xl font-medium tracking-[-0.02em] text-ink">
              Cinerata
            </span>
          </div>
          <h1
            tabIndex={-1}
            className="mb-2 font-display text-3xl font-medium tracking-[-0.025em] text-ink outline-none"
          >
            You&apos;re signed in
          </h1>
          <p className="mb-6 text-sm text-muted">
            {user.displayName ? `${user.displayName} (${user.email})` : user.email}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={nextPath}
              className="bg-accent px-5 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-on-accent hover:opacity-90"
            >
              Continue
            </Link>
            <Link
              href="/submit"
              className="border border-ink px-5 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-ink hover:text-bg"
            >
              Submit a Note
            </Link>
          </div>
        </section>
      </div>
    );
  }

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
            {mode === "forgot"
              ? "Reset your password"
              : mode === "create"
                ? "Create your account"
                : "Sign in"}
          </h1>
        </div>

        {mode === "forgot" ? (
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              clearMessages();
            }}
            className="mb-6 inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.06em] text-muted hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to sign in</span>
          </button>
        ) : (
          <Tabs
            value={mode}
            onValueChange={(value) => {
              setMode(value as "signin" | "create");
              clearMessages();
            }}
            className="mb-6"
          >
            <TabsList className="grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="create">Create account</TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        {process.env.NODE_ENV === "development" && !configured && (
          <div className="mb-5 border border-check bg-check-bg px-3.5 py-2.5 text-xs leading-relaxed text-check-ink">
            Dev note: set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
            <code>frontend/.env.local</code> to test live sign-in.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 border border-danger bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2.5 border border-verified bg-verified-bg px-3.5 py-2.5 text-sm text-verified-ink"
          >
            <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === "create" && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                Name (optional)
              </label>
              <input
                id="auth-display-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="e.g. Devon Reyes"
                className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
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
              placeholder="you@example.com"
              className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
            />
          </div>

          {mode !== "forgot" && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="font-mono text-xs uppercase tracking-[0.06em] text-muted"
                >
                  Password
                </label>
                <div className="flex items-center gap-3">
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        clearMessages();
                      }}
                      className="text-xs text-muted underline decoration-hairline underline-offset-4 hover:text-ink cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="font-mono text-xs uppercase tracking-[0.06em] text-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={mode === "create" ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === "create" ? "At least 8 characters" : "Enter password"}
                className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>
          )}

          {mode === "create" && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1.5 block font-mono text-xs uppercase tracking-[0.06em] text-muted"
              >
                Confirm password
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter password"
                className="w-full border border-hairline bg-surface-bright px-3.5 py-2.5 text-[0.9375rem] text-ink placeholder:text-muted focus:border-ink focus:outline-none"
              />
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-accent py-3 font-mono text-xs uppercase tracking-[0.08em] text-on-accent transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? mode === "forgot"
                  ? "Sending link..."
                  : mode === "create"
                    ? "Creating account..."
                    : "Signing in..."
                : mode === "forgot"
                  ? "Send reset link"
                  : mode === "create"
                    ? "Create account"
                    : "Sign in"}
            </button>
          </div>
        </form>

        {googleEnabled && mode !== "forgot" && (
          <div className="mt-5">
            <div className="mb-4 flex items-center gap-3">
              <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                Or
              </span>
              <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleSignIn}
              className="w-full border border-ink bg-surface-bright py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-ink hover:text-bg disabled:opacity-50 cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        )}

        <p className="mt-6 border-t border-hairline pt-5 text-xs leading-relaxed text-muted">
          Reading and the Guide are open to everyone. Sign in to submit notes.
        </p>
      </section>
    </div>
  );
}
