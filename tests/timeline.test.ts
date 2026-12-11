import test from "node:test";
import assert from "node:assert/strict";
import type { Contest } from "../app/types";
import {
  addDaysToDateKey,
  getTimelineRange,
  packLaneSubRows,
  stepSelectedDate,
  tzLocalMidnightToUtcMs,
} from "../lib/timeline";

test("24h timeline range computes exact local midnight-to-midnight in Asia/Kolkata, UTC, and America/Los_Angeles (including DST)", () => {
  // Asia/Kolkata (fixed UTC+05:30): Dec 6 2026 00:00 IST = Dec 5 18:30Z
  const istRange = getTimelineRange("2026-12-06", "24h", "Asia/Kolkata");
  assert.equal(new Date(istRange.startMs).toISOString(), "2026-12-05T18:30:00.000Z");
  assert.equal(new Date(istRange.endMs).toISOString(), "2026-12-06T18:30:00.000Z");
  assert.equal(istRange.endMs - istRange.startMs, 24 * 3600_000);

  // UTC: exact midnight-to-midnight
  const utcRange = getTimelineRange("2026-12-06", "24h", "UTC");
  assert.equal(new Date(utcRange.startMs).toISOString(), "2026-12-06T00:00:00.000Z");
  assert.equal(new Date(utcRange.endMs).toISOString(), "2026-12-07T00:00:00.000Z");

  // America/Los_Angeles spring-forward DST day (Sun 2026-03-08 -> 23 hours!)
  const laSpring = getTimelineRange("2026-03-08", "24h", "America/Los_Angeles");
  assert.equal(new Date(laSpring.startMs).toISOString(), "2026-03-08T08:00:00.000Z");
  assert.equal(new Date(laSpring.endMs).toISOString(), "2026-03-09T07:00:00.000Z");
  assert.equal(laSpring.endMs - laSpring.startMs, 23 * 3600_000);

  // America/Los_Angeles fall-back DST day (Sun 2026-11-01 -> 25 hours!)
  const laFall = getTimelineRange("2026-11-01", "24h", "America/Los_Angeles");
  assert.equal(new Date(laFall.startMs).toISOString(), "2026-11-01T07:00:00.000Z");
  assert.equal(new Date(laFall.endMs).toISOString(), "2026-11-02T08:00:00.000Z");
  assert.equal(laFall.endMs - laFall.startMs, 25 * 3600_000);
});

test("7d starts at selectedDate, 30d starts on selectedDate's week (Sunday), and Prev/Next step by day/week/month", () => {
  // Wed 2026-12-09 -> Sunday of that week is 2026-12-06
  const r7 = getTimelineRange("2026-12-09", "7d", "UTC");
  assert.equal(r7.startDateKey, "2026-12-09");
  assert.equal(r7.endDateKey, "2026-12-16");

  const r30 = getTimelineRange("2026-12-09", "30d", "UTC");
  assert.equal(r30.startDateKey, "2026-12-06");
  assert.equal(r30.endDateKey, addDaysToDateKey("2026-12-06", 30));

  assert.equal(stepSelectedDate("2026-12-06", "24h", 1), "2026-12-07");
  assert.equal(stepSelectedDate("2026-12-06", "24h", -1), "2026-12-05");
  assert.equal(stepSelectedDate("2026-12-06", "7d", 1), "2026-12-13");
  assert.equal(stepSelectedDate("2026-12-06", "30d", 1), "2027-01-06");
  assert.equal(tzLocalMidnightToUtcMs("2026-12-06", "Asia/Kolkata"), Date.UTC(2026, 11, 5, 18, 30, 0));
});

test("packLaneSubRows stacks overlapping pills into distinct sub-rows so pills never collide", () => {
  const mk = (id: string, startMs: number): Contest => ({
    id,
    platform: "Codeforces",
    name: id,
    url: "https://codeforces.com/contest/1",
    startMs,
    endMs: startMs + 7200_000,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(startMs + 7200_000).toISOString(),
    durationSec: 7200,
    status: "upcoming",
    kind: "rated",
    confidence: "confirmed",
    source: "official",
  });

  const packed = packLaneSubRows([
    { contest: mk("c1", 1000), leftPx: 10, widthPx: 100 },
    { contest: mk("c2", 2000), leftPx: 50, widthPx: 100 }, // overlaps c1 -> subRow 1
    { contest: mk("c3", 3000), leftPx: 120, widthPx: 90 }, // clears c1 (10+100+6=116 <= 120) -> subRow 0
  ]);

  assert.equal(packed.rowCount, 2);
  const byId = new Map(packed.placed.map((p) => [p.contest.id, p.subRow]));
  assert.equal(byId.get("c1"), 0);
  assert.equal(byId.get("c2"), 1);
  assert.equal(byId.get("c3"), 0);
});
