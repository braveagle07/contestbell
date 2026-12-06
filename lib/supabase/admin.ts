import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * SERVER-ONLY admin Supabase client for background dispatchers & maintenance scripts.
 * Never import this file from any Client Component, and NEVER expose SUPABASE_SECRET_KEY
 * or SUPABASE_SERVICE_ROLE_KEY under NEXT_PUBLIC_.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();
  if (!url || !secretKey) return null;

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
