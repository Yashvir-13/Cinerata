"use client";

import * as React from "react";
import type { Session } from "@supabase/supabase-js";

import { api } from "@/lib/api";
import { getSupabaseClient, isSupabaseAuthConfigured } from "@/lib/supabase";
import type { UserRole } from "@/lib/types";

export interface AuthSessionUser {
  email: string;
  displayName: string | null;
  // Role is always fetched from FastAPI GET /api/me (backed by Postgres profiles).
  role: UserRole;
  verifiedPersonId: string | null;
  accessToken: string;
}

interface AuthContextValue {
  user: AuthSessionUser | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ needsConfirmation: boolean }>;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

async function hydrateFromSession(session: Session): Promise<AuthSessionUser> {
  // Always read role from the backend DB instead of trusting client user_metadata.
  let role: UserRole = "reader";
  let verifiedPersonId: string | null = null;
  let resolvedEmail = session.user.email ?? "";
  try {
    const me = await api.getMe(session.access_token);
    role = me.role;
    verifiedPersonId = me.verified_person_id ?? null;
    if (me.email) resolvedEmail = me.email;
  } catch {
    role = "reader";
  }

  const meta = session.user.user_metadata as
    | { display_name?: string; full_name?: string }
    | undefined;
  const displayName =
    meta?.display_name?.trim() || meta?.full_name?.trim() || null;

  return {
    email: resolvedEmail,
    displayName,
    role,
    verifiedPersonId,
    accessToken: session.access_token,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const configured = isSupabaseAuthConfigured();

  React.useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    let active = true;
    const supabase = getSupabaseClient();

    // Hydrate initial session from localStorage and subscribe to token refreshes/sign-out across tabs.
    const loadInitial = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!active) return;
        if (!session) {
          setUser(null);
          return;
        }
        const hydrated = await hydrateFromSession(session);
        if (active) setUser(hydrated);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadInitial();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        setUser(null);
        return;
      }
      // Defer async DB role fetch outside the auth listener callback to avoid lock contention.
      void hydrateFromSession(session).then((hydrated) => {
        if (active) setUser(hydrated);
      });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured]);

  const signIn = React.useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      throw new Error(error?.message || "Email or password was not recognized.");
    }
    const hydrated = await hydrateFromSession(data.session);
    setUser(hydrated);
  }, []);

  const signUp = React.useCallback(
    async (email: string, password: string, displayName?: string) => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: displayName?.trim() ? { display_name: displayName.trim() } : undefined,
        },
      });
      if (error) {
        throw new Error(error.message || "Could not create your account right now.");
      }
      if (data.session) {
        const hydrated = await hydrateFromSession(data.session);
        setUser(hydrated);
        return { needsConfirmation: false };
      }
      return { needsConfirmation: true };
    },
    []
  );

  const signInWithGoogle = React.useCallback(async (nextPath = "/") => {
    const supabase = getSupabaseClient();
    const safeNext =
      nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
    const redirectTo = `${window.location.origin}${safeNext}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      throw new Error(error.message || "Could not start Google sign-in right now.");
    }
  }, []);

  const requestPasswordReset = React.useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    const redirectTo = `${window.location.origin}/login/reset`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      throw new Error(error.message || "Could not send reset link right now.");
    }
  }, []);

  const updatePassword = React.useCallback(async (newPassword: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(error.message || "Could not update your password right now.");
    }
  }, []);

  const signOut = React.useCallback(async () => {
    setUser(null);
    if (!configured) return;
    try {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
    } catch {
      // Clearing local state is enough if the remote sign-out request fails.
    }
  }, [configured]);

  const value = React.useMemo(
    () => ({
      user,
      loading,
      configured,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      updatePassword,
      signOut,
    }),
    [
      user,
      loading,
      configured,
      signIn,
      signUp,
      signInWithGoogle,
      requestPasswordReset,
      updatePassword,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
