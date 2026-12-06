import test from "node:test";
import assert from "node:assert/strict";
import { computeCountdown, formatDuration, getZoneAbbr } from "../lib/utils";

test("duration formatting produces 45m, 1h 30m, 2h 15m, 14d (never 336h)", () => {
  assert.equal(formatDuration(0), "—");
  assert.equal(formatDuration(45 * 60), "45m");
  assert.equal(formatDuration(90 * 60), "1h 30m");
  assert.equal(formatDuration(135 * 60), "2h 15m");
  assert.equal(formatDuration(2 * 3600), "2h");
  assert.equal(formatDuration(14 * 24 * 3600), "14d");
  assert.equal(formatDuration(36 * 3600), "1d 12h");
  assert.equal(formatDuration(7 * 24 * 3600).includes("168h"), false);
});

test("zone labels handle Asia/Kolkata -> IST, UTC, and America/Los_Angeles with DST", () => {
  const winter = new Date("2026-01-15T12:00:00Z");
  const summer = new Date("2026-07-15T12:00:00Z");

  assert.equal(getZoneAbbr("Asia/Kolkata", winter), "IST");
  assert.equal(getZoneAbbr("Asia/Kolkata", summer), "IST");
  assert.equal(getZoneAbbr("Asia/Calcutta", winter), "IST");
  assert.equal(getZoneAbbr("UTC", winter), "UTC");
  assert.equal(getZoneAbbr("America/Los_Angeles", winter), "PST");
  assert.equal(getZoneAbbr("America/Los_Angeles", summer), "PDT");

  // Zone without a short English abbreviation falls back to GMT+x
  const parisWinter = getZoneAbbr("Europe/Paris", winter);
  assert.match(parisWinter, /^(CET|GMT\+1)$/);
});

test("countdown formatting at 48h, 1h, 10m, and 0 boundaries", () => {
  const now = Date.UTC(2026, 11, 6, 12, 0, 0);
  const SEC = 1000;
  const MIN = 60 * SEC;
  const HOUR = 60 * MIN;

  // Over 48h -> "Xd Yh"
  const over48h = computeCountdown(now + 49 * HOUR, now);
  assert.equal(over48h.text, "2d 1h");
  assert.equal(over48h.isUrgent, false);
  assert.equal(over48h.isOver, false);

  const justOver48h = computeCountdown(now + 48 * HOUR + 1 * SEC, now);
  assert.equal(justOver48h.text, "2d 0h");

  // Exactly 48h -> "48h 00m 00s" (1h to 48h range)
  const at48h = computeCountdown(now + 48 * HOUR, now);
  assert.equal(at48h.text, "48h 00m 00s");
  assert.equal(at48h.isUrgent, false);

  // Exactly 1h -> "1h 00m 00s"
  const at1h = computeCountdown(now + 1 * HOUR, now);
  assert.equal(at1h.text, "1h 00m 00s");
  assert.equal(at1h.isUrgent, false);

  // Just under 1h -> "59:59"
  const under1h = computeCountdown(now + 1 * HOUR - 1 * SEC, now);
  assert.equal(under1h.text, "59:59");
  assert.equal(under1h.isUrgent, false);

  // Exactly 10m -> "10:00", NOT urgent yet
  const at10m = computeCountdown(now + 10 * MIN, now);
  assert.equal(at10m.text, "10:00");
  assert.equal(at10m.isUrgent, false);

  // Under 10m -> "09:59", urgent!
  const under10m = computeCountdown(now + 10 * MIN - 1 * SEC, now);
  assert.equal(under10m.text, "09:59");
  assert.equal(under10m.isUrgent, true);

  // At 0 -> "Live", isOver: true
  const at0 = computeCountdown(now, now);
  assert.equal(at0.text, "Live");
  assert.equal(at0.isOver, true);
  assert.equal(at0.isUrgent, false);
});
