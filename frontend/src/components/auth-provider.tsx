"use client";

import * as React from "react";

import {
  api,
  isSupabaseAuthConfigured,
  refreshSupabaseSession,
  signInWithSupabasePassword,
  signOutFromSupabase,
  signUpWithSupabasePassword,
  type SupabaseAuthSession,
} from "@/lib/api";
import type { UserRole } from "@/lib/types";

const SESSION_KEY = "cinerata.auth.session";

export interface AuthSessionUser {
  email: string;
  displayName: string | null;
  // Role is always fetched from FastAPI GET /api/me (backed by Postgres profiles).
  role: UserRole;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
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
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

function saveSession(session: AuthSessionUser | null) {
  try {
    if (!session) {
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors inside restricted browsing modes.
  }
}

function readStoredSession(): AuthSessionUser | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSessionUser>;
    if (!parsed.accessToken || !parsed.email || !parsed.role) return null;
    return {
      email: parsed.email,
      displayName: parsed.displayName ?? null,
      role: parsed.role,
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: typeof parsed.expiresAt === "number" ? parsed.expiresAt : 0,
    };
  } catch {
    return null;
  }
}

async function hydrateSession(
  rawSession: SupabaseAuthSession,
  fallbackEmail: string,
  fallbackDisplayName?: string | null
): Promise<AuthSessionUser> {
  // Always read role from the backend DB instead of trusting user_metadata.
  let role: UserRole = "reader";
  let resolvedEmail = rawSession.user?.email || fallbackEmail;
  try {
    const me = await api.getMe(rawSession.access_token);
    role = me.role;
    if (me.email) resolvedEmail = me.email;
  } catch {
    role = "reader";
  }

  const displayName =
    fallbackDisplayName?.trim() ||
    rawSession.user?.user_metadata?.display_name?.trim() ||
    rawSession.user?.user_metadata?.full_name?.trim() ||
    null;

  const expiresInMs = (rawSession.expires_in ?? 3600) * 1000;
  return {
    email: resolvedEmail,
    displayName,
    role,
    accessToken: rawSession.access_token,
    refreshToken: rawSession.refresh_token ?? null,
    expiresAt: Date.now() + expiresInMs,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const configured = isSupabaseAuthConfigured();

  React.useEffect(() => {
    let active = true;

    const restore = async () => {
      const stored = readStoredSession();
      if (!stored) {
        if (active) setLoading(false);
        return;
      }

      try {
        if (stored.expiresAt > 0 && stored.expiresAt <= Date.now() + 60_000) {
          if (stored.refreshToken && configured) {
            const refreshed = await refreshSupabaseSession(stored.refreshToken);
            const hydrated = await hydrateSession(
              refreshed,
              stored.email,
              stored.displayName
            );
            if (active) {
              setUser(hydrated);
              saveSession(hydrated);
            }
          } else {
            saveSession(null);
            if (active) setUser(null);
          }
        } else {
          if (active) setUser(stored);
          // Re-verify server role quietly in the background.
          try {
            const me = await api.getMe(stored.accessToken);
            if (active && me.role !== stored.role) {
              const updated = { ...stored, role: me.role };
              setUser(updated);
              saveSession(updated);
            }
          } catch {
            // Keep existing session if network blips; server still enforces auth on every write.
          }
        }
      } catch {
        saveSession(null);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    };

    void restore();
    return () => {
      active = false;
    };
  }, [configured]);

  const signIn = React.useCallback(async (email: string, password: string) => {
    const raw = await signInWithSupabasePassword(email, password);
    const hydrated = await hydrateSession(raw, email);
    setUser(hydrated);
    saveSession(hydrated);
  }, []);

  const signUp = React.useCallback(
    async (email: string, password: string, displayName?: string) => {
      const result = await signUpWithSupabasePassword(email, password, displayName);
      if (result.session) {
        const hydrated = await hydrateSession(result.session, email, displayName);
        setUser(hydrated);
        saveSession(hydrated);
        return { needsConfirmation: false };
      }
      return { needsConfirmation: result.needsConfirmation };
    },
    []
  );

  const signOut = React.useCallback(async () => {
    const token = user?.accessToken;
    setUser(null);
    saveSession(null);
    if (token && configured) {
      await signOutFromSupabase(token);
    }
  }, [user, configured]);

  const value = React.useMemo(
    () => ({ user, loading, configured, signIn, signUp, signOut }),
    [user, loading, configured, signIn, signUp, signOut]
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
