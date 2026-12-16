import { NextResponse } from "next/server";
import { getContestsSnapshot } from "@/lib/contest-service";
import {
  type StoredReminderRow,
  pushLogDedupeKey,
  selectDuePushDispatches,
} from "@/lib/dispatch-reminders";
import type { ReminderLeadOffset } from "@/lib/prefs";
import {
  configureVapidDetails,
  createSupabaseAdminClient,
} from "@/lib/supabase/admin";
import { formatDisplayTime } from "@/lib/utils";
import {
  dispatchWebPushToSubscriptions,
  type PushSubscriptionRow,
} from "@/lib/web-push-sender";

const OFFSET_TITLE: Record<ReminderLeadOffset, string> = {
  "24h": "Contest tomorrow",
  "1h": "Starts in 1 hour",
  "15m": "Starts in 15 minutes",
  at_start: "Contest starting now",
};

async function handleDispatch(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized dispatcher request." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Server admin credentials are not configured." },
      { status: 503 }
    );
  }

  if (!configureVapidDetails()) {
    return NextResponse.json(
      { error: "Push notification keys are not configured." },
      { status: 503 }
    );
  }

  const nowMs = Date.now();
  const [snapshot, remindersRes] = await Promise.all([
    getContestsSnapshot(),
    admin
      .from("reminders")
      .select(
        "id, user_id, contest_id, contest_name, platform, contest_url, start_ms, end_ms, confidence, offsets, timezone, muted"
      )
      .eq("muted", false)
      .eq("confidence", "confirmed")
      .gt("end_ms", nowMs),
  ]);

  if (remindersRes.error) {
    return NextResponse.json({ error: "Could not query scheduled reminders." }, { status: 500 });
  }

  const reminders = (remindersRes.data ?? []) as StoredReminderRow[];
  const contestIds = Array.from(new Set(reminders.map((r) => r.contest_id)));

  const sentLogKeys = new Set<string>();
  if (contestIds.length > 0) {
    const { data: logRows } = await admin
      .from("notification_log")
      .select("user_id, contest_id, offset_key")
      .eq("channel", "web_push")
      .in("contest_id", contestIds);

    for (const row of logRows ?? []) {
      sentLogKeys.add(pushLogDedupeKey(row.user_id, row.contest_id, row.offset_key));
    }
  }

  const confirmedContests = snapshot.contests.filter((c) => c.confidence === "confirmed");
  const dueDispatches = selectDuePushDispatches({
    confirmedContests,
    reminders,
    sentLogKeys,
    nowMs,
  });

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let expiredRemovedCount = 0;

  for (const item of dueDispatches) {
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", item.userId);

    const typedSubs = (subs ?? []) as PushSubscriptionRow[];
    if (typedSubs.length === 0) {
      skippedCount++;
      await admin.from("notification_log").upsert(
        {
          user_id: item.userId,
          contest_id: item.contestId,
          contest_name: item.contestName,
          platform: item.platform,
          offset_key: item.offsetKey,
          channel: "web_push",
          status: "skipped",
          scheduled_for: new Date(item.startMs).toISOString(),
          error_message: "No active push subscription registered",
        },
        { onConflict: "user_id,contest_id,offset_key,channel", ignoreDuplicates: true }
      );
      continue;
    }

    const startFormatted = formatDisplayTime(item.startMs, item.timezone);
    const batch = await dispatchWebPushToSubscriptions({
      subscriptions: typedSubs,
      payload: {
        title: `${OFFSET_TITLE[item.offsetKey]}: ${item.contestName}`,
        body: `${item.platform} · ${startFormatted}`,
        url: item.targetUrl,
        tag: `${item.contestId}::${item.offsetKey}`,
        icon: "/logos/brand/icon-192.png",
        badge: "/logos/brand/icon-192.png",
        vibrate: [200, 100, 200],
        renotify: false,
      },
      onDeleteExpired: async (subscriptionId) => {
        await admin.from("push_subscriptions").delete().eq("id", subscriptionId);
      },
    });

    expiredRemovedCount += batch.expiredRemoved;
    const anyDelivered = batch.sent > 0;
    if (anyDelivered) sentCount++;
    else failedCount++;

    await admin.from("notification_log").upsert(
      {
        user_id: item.userId,
        contest_id: item.contestId,
        contest_name: item.contestName,
        platform: item.platform,
        offset_key: item.offsetKey,
        channel: "web_push",
        status: anyDelivered ? "sent" : "failed",
        scheduled_for: new Date(item.startMs).toISOString(),
        error_message: anyDelivered ? null : batch.lastError,
      },
      { onConflict: "user_id,contest_id,offset_key,channel", ignoreDuplicates: true }
    );
  }

  const summaryPayload = {
    ok: true,
    checked: dueDispatches.length,
    sent: sentCount,
    failed: failedCount,
    skipped: skippedCount,
    expiredRemoved: expiredRemovedCount,
    runAt: new Date(nowMs).toISOString(),
  };

  console.info("[push-dispatch] summary:", JSON.stringify(summaryPayload));

  await admin.from("reminder_dispatch_cursor").upsert({
    id: 1,
    last_run_at: new Date(nowMs).toISOString(),
    last_status: `sent=${sentCount} failed=${failedCount} skipped=${skippedCount} expired=${expiredRemovedCount}`,
    last_dispatched_count: sentCount,
  });

  return NextResponse.json(summaryPayload);
}

export async function POST(request: Request) {
  return handleDispatch(request);
}

export async function GET(request: Request) {
  return handleDispatch(request);
}
