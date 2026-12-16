import test from "node:test";
import assert from "node:assert/strict";
import type { Contest } from "../app/types";
import {
  evaluateDueReminders,
  formatNotificationCopy,
  reminderFiredKey,
} from "../lib/notifications";
import type { ReminderLeadOffset } from "../lib/prefs";

function makeContest(overrides: Partial<Contest> = {}): Contest {
  const startMs = Date.UTC(2026, 11, 20, 14, 30, 0); // 20:00 IST / 06:30 PST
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

test("evaluateDueReminders fires once per contest+offset, skips already-fired, muted, and estimated", () => {
  const cf = makeContest();
  const mutedCf = makeContest({
    id: "Codeforces:2501",
    name: "Codeforces Muted Round",
    url: "https://codeforces.com/contest/2501",
  });
  const est = makeContest({
    id: "LeetCode:est-540",
    platform: "LeetCode",
    name: "LeetCode Weekly 540",
    confidence: "estimated",
    source: "estimated",
  });

  // 15 minutes before startMs
  const nowAt15m = cf.startMs - 15 * 60 * 1000;
  const offsets: Record<string, ReminderLeadOffset[]> = {
    [cf.id]: ["24h", "1h", "15m", "at_start"],
    [mutedCf.id]: ["15m"],
    [est.id]: ["15m"],
  };

  const firstPass = evaluateDueReminders({
    contests: [cf, mutedCf, est],
    nowMs: nowAt15m,
    scheduledIds: new Set([cf.id, mutedCf.id, est.id]),
    mutedIds: new Set([mutedCf.id]),
    getOffsets: (id) => offsets[id] ?? [],
    timezone: "Asia/Kolkata",
    alreadyFiredKeys: new Set(),
  });

  assert.equal(firstPass.length, 1);
  assert.equal(firstPass[0].contest.id, cf.id);
  assert.equal(firstPass[0].offsetKey, "15m");
  assert.match(firstPass[0].title, /starts in 15 minutes/);
  assert.match(firstPass[0].body, /IST/);

  // Re-evaluating 5 seconds later with alreadyFiredKeys populated must produce 0 duplicates
  const secondPass = evaluateDueReminders({
    contests: [cf, mutedCf, est],
    nowMs: nowAt15m + 5_000,
    scheduledIds: new Set([cf.id, mutedCf.id, est.id]),
    mutedIds: new Set([mutedCf.id]),
    getOffsets: (id) => offsets[id] ?? [],
    timezone: "Asia/Kolkata",
    alreadyFiredKeys: new Set([reminderFiredKey(cf.id, "15m")]),
  });

  assert.equal(secondPass.length, 0);
});

test("formatNotificationCopy reflects the user's selected timezone", () => {
  const contest = makeContest();
  const nowMs = contest.startMs - 30 * 60 * 1000;

  const istCopy = formatNotificationCopy(contest, "15m", "Asia/Kolkata", nowMs);
  assert.match(istCopy.title, /starts in 30 minutes/);
  assert.match(istCopy.body, /IST/);

  const laCopy = formatNotificationCopy(contest, "15m", "America/Los_Angeles", nowMs);
  assert.match(laCopy.body, /PST|PDT/);
});

test("evaluateDueReminders catchUp fires missed alerts within 60m once and skips >60m", () => {
  const contest = makeContest();
  const fire15m = contest.startMs - 15 * 60 * 1000;
  // User returns 35 minutes after 15m reminder became due (contest still hasn't ended)
  const missed35mNow = fire15m + 35 * 60 * 1000;

  const caught = evaluateDueReminders({
    contests: [contest],
    nowMs: missed35mNow,
    scheduledIds: new Set([contest.id]),
    mutedIds: new Set(),
    getOffsets: () => ["15m"],
    timezone: "Asia/Kolkata",
    alreadyFiredKeys: new Set(),
    catchUp: true,
  });

  assert.equal(caught.length, 1);
  assert.equal(caught[0].isMissedCatchUp, true);
  assert.match(caught[0].body, /^Missed while you were away/);

  // Dedupe: calling again with alreadyFiredKeys populated must produce 0 duplicates
  const replay = evaluateDueReminders({
    contests: [contest],
    nowMs: missed35mNow + 10_000,
    scheduledIds: new Set([contest.id]),
    mutedIds: new Set(),
    getOffsets: () => ["15m"],
    timezone: "Asia/Kolkata",
    alreadyFiredKeys: new Set([reminderFiredKey(contest.id, "15m")]),
    catchUp: true,
  });
  assert.equal(replay.length, 0);

  // Too old: 65 minutes past the fire time (>60m window) must NOT fire even with catchUp:true
  const tooOld = evaluateDueReminders({
    contests: [contest],
    nowMs: fire15m + 65 * 60 * 1000,
    scheduledIds: new Set([contest.id]),
    mutedIds: new Set(),
    getOffsets: () => ["15m"],
    timezone: "Asia/Kolkata",
    alreadyFiredKeys: new Set(),
    catchUp: true,
  });
  assert.equal(tooOld.length, 0);
});
