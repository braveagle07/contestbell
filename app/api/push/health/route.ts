import { NextResponse } from "next/server";
import { getPushServerConfigStatus } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const deviceEndpoint = searchParams.get("endpoint")?.trim() || null;

  const cfg = getPushServerConfigStatus();
  const serverConfig = {
    vapidConfigured: cfg.vapidConfigured,
    cronSecretConfigured: cfg.cronSecretConfigured,
    secretKeyConfigured: cfg.secretKeyConfigured,
  };

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      authenticated: false,
      serverConfig,
      deviceCount: 0,
      deviceOnServer: null,
      recentLogs: [],
    });
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user) {
    return NextResponse.json({
      authenticated: false,
      serverConfig,
      deviceCount: 0,
      deviceOnServer: null,
      recentLogs: [],
    });
  }

  const [subsRes, logsRes] = await Promise.all([
    supabase
      .from("push_subscriptions")
      .select("id, endpoint")
      .eq("user_id", user.id),
    supabase
      .from("notification_log")
      .select("id, contest_name, platform, offset_key, channel, status, delivered_at, error_message")
      .eq("user_id", user.id)
      .order("delivered_at", { ascending: false })
      .limit(5),
  ]);

  const subs = subsRes.data ?? [];
  const deviceOnServer =
    deviceEndpoint === null ? null : subs.some((row) => row.endpoint === deviceEndpoint);

  const recentLogs = (logsRes.data ?? []).map((row) => ({
    id: row.id as string,
    contestName: (row.contest_name as string | null) ?? "Contest reminder",
    platform: (row.platform as string | null) ?? "",
    offsetKey: row.offset_key as string,
    channel: row.channel as string,
    status: row.status as string,
    deliveredAt: row.delivered_at as string,
    errorMessage: (row.error_message as string | null) ?? null,
  }));

  return NextResponse.json({
    authenticated: true,
    serverConfig,
    deviceCount: subs.length,
    deviceOnServer,
    recentLogs,
  });
}
