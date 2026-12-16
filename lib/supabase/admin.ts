import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { setVapidDetails } from "web-push";

export interface PushServerConfigStatus {
  vapidConfigured: boolean;
  cronSecretConfigured: boolean;
  secretKeyConfigured: boolean;
  vapidSubject: string;
}

export function getPushServerConfigStatus(): PushServerConfigStatus {
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:thedevasanth@gmail.com";

  return {
    vapidConfigured: Boolean(vapidPublic && vapidPrivate),
    cronSecretConfigured: Boolean(cronSecret),
    secretKeyConfigured: Boolean(secretKey),
    vapidSubject,
  };
}

export function configureVapidDetails(): boolean {
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!vapidPublic || !vapidPrivate) return false;
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:thedevasanth@gmail.com";
  setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  return true;
}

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
