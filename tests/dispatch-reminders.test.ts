import test from "node:test";
import assert from "node:assert/strict";
import type { Contest } from "../app/types";
import {
  DISPATCH_WINDOW_FUTURE_MS,
  DISPATCH_WINDOW_PAST_MS,
  MAX_POST_START_DISPATCH_MS,
  type StoredReminderRow,
  pushLogDedupeKey,
  selectDuePushDispatches,
} from "../lib/dispatch-reminders";

function makeContest(overrides: Partial<Contest> = {}): Contest {
  const startMs = Date.UTC(2026, 11, 20, 14, 30, 0);
  return {
    id: "Codeforces:2500",
    platform: "Codeforces",
    name: "Codeforces Round 1050 (Div. 2)",
    url: "https://codeforces.com/contest/2500",
    startMs,
    endMs: startMs + 7200_000,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(startMs + 7200_000).toISOString(),
    durationSec: 7200,
    status: "upcoming",
    kind: "rated",
    confidence: "confirmed",
    source: "official",
    ...overrides,
  };
}

function makeReminder(overrides: Partial<StoredReminderRow> = {}): StoredReminderRow {
  const startMs = Date.UTC(2026, 11, 20, 14, 30, 0);
  return {
    id: "rem-1",
    user_id: "user-1",
    contest_id: "Codeforces:2500",
    contest_name: "Codeforces Round 1050 (Div. 2)",
    platform: "Codeforces",
    contest_url: "https://codeforces.com/contest/2500",
    start_ms: startMs,
    end_ms: startMs + 7200_000,
    confidence: "confirmed",
    offsets: ["24h", "1h", "15m", "at_start"],
    timezone: "Asia/Kolkata",
    muted: false,
    ...overrides,
  };
}

test("selectDuePushDispatches triggers inside +/-5m window, ignores outside window, and stays idempotent", () => {
  const contest = makeContest();
  // Fire time for 15m offset
  const fire15m = contest.startMs - 15 * 60 * 1000;
  // Simulate 5-minute cron landing 2m30s after the 15m boundary
  const nowMs = fire15m + 2.5 * 60 * 1000;

  const rem = makeReminder();
  const estRem = makeReminder({
    id: "rem-est",
    contest_id: "LeetCode:est-540",
    contest_name: "Weekly EST",
    confidence: "estimated",
  });
  const mutedRem = makeReminder({
    id: "rem-muted",
    user_id: "user-2",
    muted: true,
  });

  const sentKeys = new Set<string>();
  const firstRun = selectDuePushDispatches({
    confirmedContests: [
      contest,
      makeContest({ id: "LeetCode:est-540", confidence: "estimated", source: "estimated" }),
    ],
    reminders: [rem, estRem, mutedRem],
    sentLogKeys: sentKeys,
    nowMs,
  });

  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].userId, "user-1");
  assert.equal(firstRun[0].contestId, "Codeforces:2500");
  assert.equal(firstRun[0].offsetKey, "15m");
  assert.equal(firstRun[0].targetUrl, "/contests/cf-2500");

  // Mark as logged and re-run inside same window -> must send NOTHING twice
  sentKeys.add(pushLogDedupeKey("user-1", "Codeforces:2500", "15m"));
  const secondRun = selectDuePushDispatches({
    confirmedContests: [contest],
    reminders: [rem],
    sentLogKeys: sentKeys,
    nowMs: nowMs + 60_000,
  });
  assert.equal(secondRun.length, 0);
});

test("selectDuePushDispatches enforces exact +/-5m boundary and honors rescheduled live confirmed startMs", () => {
  const shiftedStartMs = Date.UTC(2026, 11, 20, 15, 0, 0); // +30m later than DB row
  const liveContest = makeContest({ startMs: shiftedStartMs, endMs: shiftedStartMs + 7200_000 });
  const storedRow = makeReminder({ offsets: ["15m"] }); // old startMs was 14:30 UTC

  const oldFire = storedRow.start_ms - 15 * 60_000;
  const atOldFire = selectDuePushDispatches({
    confirmedContests: [liveContest],
    reminders: [storedRow],
    sentLogKeys: new Set(),
    nowMs: oldFire,
  });
  assert.equal(atOldFire.length, 0);

  const newFire = shiftedStartMs - 15 * 60_000;
  const justTooLate = selectDuePushDispatches({
    confirmedContests: [liveContest],
    reminders: [storedRow],
    sentLogKeys: new Set(),
    nowMs: newFire + DISPATCH_WINDOW_PAST_MS + 1,
  });
  assert.equal(justTooLate.length, 0);

  const withinFutureEdge = selectDuePushDispatches({
    confirmedContests: [liveContest],
    reminders: [storedRow],
    sentLogKeys: new Set(),
    nowMs: newFire - DISPATCH_WINDOW_FUTURE_MS,
  });
  assert.equal(withinFutureEdge.length, 1);
  assert.equal(withinFutureEdge[0].startMs, shiftedStartMs);
});

test("selectDuePushDispatches supports 20m catch-up window but cuts off 10m after startMs", () => {
  const contest = makeContest();
  const rem24hAndStart = makeReminder({ offsets: ["24h", "at_start"] });

  // 18 minutes late after 24h offset fireTime -> still caught by 20m past window
  const fire24h = contest.startMs - 24 * 60 * 60 * 1000;
  const late24h = selectDuePushDispatches({
    confirmedContests: [contest],
    reminders: [rem24hAndStart],
    sentLogKeys: new Set(),
    nowMs: fire24h + 18 * 60 * 1000,
  });
  assert.equal(late24h.length, 1);
  assert.equal(late24h[0].offsetKey, "24h");

  // 9 minutes after contest start -> within MAX_POST_START_DISPATCH_MS (10m), so at_start still fires
  const postStart9m = selectDuePushDispatches({
    confirmedContests: [contest],
    reminders: [makeReminder({ offsets: ["15m", "at_start"] })],
    sentLogKeys: new Set(),
    nowMs: contest.startMs + 9 * 60 * 1000,
  });
  assert.equal(postStart9m.length, 1);
  assert.equal(postStart9m[0].offsetKey, "at_start");

  // 11 minutes after contest start (> 10m post-start cutoff) -> neither 15m nor at_start may fire
  const postStart11m = selectDuePushDispatches({
    confirmedContests: [contest],
    reminders: [makeReminder({ offsets: ["15m", "at_start"] })],
    sentLogKeys: new Set(),
    nowMs: contest.startMs + MAX_POST_START_DISPATCH_MS + 60_000,
  });
  assert.equal(postStart11m.length, 0);
});
