import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

const lowerUrl = (supabaseUrl ?? "").toLowerCase();
const lowerKey = (supabaseAnonKey ?? "").toLowerCase();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    lowerUrl.startsWith("https://") &&
    !lowerUrl.includes("your-project-ref") &&
    !lowerUrl.includes("your_project_ref") &&
    !lowerKey.includes("your-supabase-anon-key") &&
    !lowerKey.includes("your_supabase_anon_key") &&
    supabaseAnonKey.length >= 30,
);

export const supabase = createClient(
  isSupabaseConfigured && supabaseUrl
    ? supabaseUrl
    : "https://placeholder-project.supabase.co",
  isSupabaseConfigured && supabaseAnonKey
    ? supabaseAnonKey
    : "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

/** Non-persisted client used when creating a new staff/agent auth user without logging out the current admin. */
export function createIsolatedAuthClient() {
  return createClient(
    isSupabaseConfigured && supabaseUrl
      ? supabaseUrl
      : "https://placeholder-project.supabase.co",
    isSupabaseConfigured && supabaseAnonKey
      ? supabaseAnonKey
      : "placeholder-anon-key",
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: `rms-provision-${Date.now()}`,
      },
    },
  );
}
