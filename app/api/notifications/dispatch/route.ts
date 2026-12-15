import { NextResponse } from "next/server";
import { setVapidDetails, sendNotification } from "web-push";
import { getContestsSnapshot } from "@/lib/contest-service";
import {
  type StoredReminderRow,
  pushLogDedupeKey,
  selectDuePushDispatches,
} from "@/lib/dispatch-reminders";
import type { ReminderLeadOffset } from "@/lib/prefs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatDisplayTime } from "@/lib/utils";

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
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:thedevasanth@gmail.com";

  if (!admin) {
    return NextResponse.json(
      { error: "Server admin credentials are not configured." },
      { status: 503 }
    );
  }

  if (!vapidPublic || !vapidPrivate) {
    return NextResponse.json(
      { error: "Push notification keys are not configured." },
      { status: 503 }
    );
  }

  setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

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

  for (const item of dueDispatches) {
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", item.userId);

    if (!subs || subs.length === 0) {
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
    const payload = JSON.stringify({
      title: `${OFFSET_TITLE[item.offsetKey]}: ${item.contestName}`,
      body: `${item.platform} · ${startFormatted}`,
      url: item.targetUrl,
      tag: `${item.contestId}::${item.offsetKey}`,
    });

    let anyDelivered = false;
    let lastError: string | null = null;

    for (const sub of subs) {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        anyDelivered = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        // Clean up expired/unsubscribed push endpoints (HTTP 404 or 410)
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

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
        error_message: anyDelivered ? null : lastError,
      },
      { onConflict: "user_id,contest_id,offset_key,channel", ignoreDuplicates: true }
    );
  }

  await admin.from("reminder_dispatch_cursor").upsert({
    id: 1,
    last_run_at: new Date(nowMs).toISOString(),
    last_status: `sent=${sentCount} failed=${failedCount} skipped=${skippedCount}`,
    last_dispatched_count: sentCount,
  });

  return NextResponse.json({
    ok: true,
    checked: dueDispatches.length,
    sent: sentCount,
    failed: failedCount,
    skipped: skippedCount,
  });
}

export async function POST(request: Request) {
  return handleDispatch(request);
}

export async function GET(request: Request) {
  return handleDispatch(request);
}
