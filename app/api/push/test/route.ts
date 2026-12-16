import { NextResponse } from "next/server";
import {
  configureVapidDetails,
  getPushServerConfigStatus,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  dispatchWebPushToSubscriptions,
  type PushSubscriptionRow,
} from "@/lib/web-push-sender";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase authentication is not configured on this server.", summary: "Push not configured on server" },
      { status: 503 }
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData?.user;
  if (!user) {
    return NextResponse.json(
      { error: "Sign in with Google to send a test push.", summary: "Sign in required" },
      { status: 401 }
    );
  }

  if (!configureVapidDetails()) {
    return NextResponse.json(
      {
        error: "Push not configured on server",
        summary: "Push not configured on server",
        config: getPushServerConfigStatus(),
      },
      { status: 503 }
    );
  }

  const { data: subs, error: queryErr } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", user.id);

  if (queryErr) {
    return NextResponse.json(
      { error: "Could not read push subscriptions.", summary: "Could not read your stored devices." },
      { status: 500 }
    );
  }

  const typedSubs = (subs ?? []) as PushSubscriptionRow[];
  const batch = await dispatchWebPushToSubscriptions({
    subscriptions: typedSubs,
    payload: {
      title: "ContestBell Test Push",
      body: "Background push delivery reached your device notification tray.",
      url: "/reminders",
      tag: `contestbell-test-push-${Date.now()}`,
      icon: "/logos/brand/icon-192.png",
      badge: "/logos/brand/icon-192.png",
      vibrate: [200, 100, 200],
      renotify: false,
    },
    onDeleteExpired: async (subscriptionId) => {
      await supabase
        .from("push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .eq("id", subscriptionId);
    },
  });

  console.info(
    "[push-test] user=",
    user.id.slice(0, 8),
    "total=",
    typedSubs.length,
    "sent=",
    batch.sent,
    "expired=",
    batch.expiredRemoved,
    "failed=",
    batch.failed
  );

  return NextResponse.json({
    ok: batch.sent > 0,
    totalDevices: typedSubs.length,
    sent: batch.sent,
    expiredRemoved: batch.expiredRemoved,
    failed: batch.failed,
    summary: batch.summary,
    results: batch.results,
  });
}
