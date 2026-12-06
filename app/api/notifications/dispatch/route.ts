import { NextResponse } from "next/server";
import { setVapidDetails, sendNotification } from "web-push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatDisplayTime } from "@/lib/utils";
import type { ReminderLeadOffset } from "@/lib/prefs";

interface DueReminderRow {
  reminder_id: string;
  user_id: string;
  contest_id: string;
  contest_name: string;
  platform: string;
  contest_url: string | null;
  start_ms: number;
  offset_key: ReminderLeadOffset;
  timezone: string;
}

const OFFSET_TITLE: Record<ReminderLeadOffset, string> = {
  "24h": "Contest tomorrow",
  "1h": "Starts in 1 hour",
  "15m": "Starts in 15 minutes",
  at_start: "Contest starting now",
};

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized dispatcher invocation." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const vapidSubject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@contestbell.local";

  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not configured." },
      { status: 503 }
    );
  }

  if (!vapidPublic || !vapidPrivate) {
    return NextResponse.json(
      { error: "VAPID keys are not configured for Web Push dispatch." },
      { status: 503 }
    );
  }

  setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const nowMs = Date.now();
  const { data: dueRows, error: rpcErr } = await admin.rpc("get_due_reminders", {
    p_now_ms: nowMs,
  });

  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 500 });
  }

  const rows = (dueRows ?? []) as DueReminderRow[];
  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const row of rows) {
    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", row.user_id);

    if (!subs || subs.length === 0) {
      skippedCount++;
      await admin.from("notification_log").upsert(
        {
          user_id: row.user_id,
          contest_id: row.contest_id,
          contest_name: row.contest_name,
          platform: row.platform,
          offset_key: row.offset_key,
          channel: "web_push",
          status: "skipped",
          scheduled_for: new Date(row.start_ms).toISOString(),
          error_message: "No active push subscription registered",
        },
        { onConflict: "user_id,contest_id,offset_key,channel", ignoreDuplicates: true }
      );
      continue;
    }

    const startFormatted = formatDisplayTime(Number(row.start_ms), row.timezone || "Asia/Kolkata");
    const payload = JSON.stringify({
      title: `${OFFSET_TITLE[row.offset_key]}: ${row.contest_name}`,
      body: `${row.platform} · ${startFormatted}`,
      url: row.contest_url || "/reminders",
      tag: `${row.contest_id}-${row.offset_key}`,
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
        // Clean up expired/unsubscribed endpoints (404/410)
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

    if (anyDelivered) sentCount++;
    else failedCount++;

    await admin.from("notification_log").upsert(
      {
        user_id: row.user_id,
        contest_id: row.contest_id,
        contest_name: row.contest_name,
        platform: row.platform,
        offset_key: row.offset_key,
        channel: "web_push",
        status: anyDelivered ? "sent" : "failed",
        scheduled_for: new Date(row.start_ms).toISOString(),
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
    checked: rows.length,
    sent: sentCount,
    failed: failedCount,
    skipped: skippedCount,
  });
}
