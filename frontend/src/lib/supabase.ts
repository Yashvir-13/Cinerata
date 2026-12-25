import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function isGoogleAuthEnabled(): boolean {
  return (
    isSupabaseAuthConfigured() &&
    process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH?.trim().toLowerCase() === "true"
  );
}

/**
 * Shared browser Supabase client using localStorage so sign-in persists across tabs.
 * Roles and permissions are never trusted from the client — FastAPI verifies JWTs
 * and reads `profiles.role` from Postgres on every protected call.
 */
export function getSupabaseClient(): SupabaseClient {
  if (typeof window === "undefined") {
    throw new Error("getSupabaseClient must only be called in the browser.");
  }
  if (browserClient) return browserClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    throw new Error("Sign-in is not configured in this environment.");
  }

  browserClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
    },
  });
  return browserClient;
}
