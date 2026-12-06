import test from "node:test";
import assert from "node:assert/strict";
import { Contest } from "../app/types";
import { rankHeroContests } from "../lib/priority";

const NOW = Date.UTC(2026, 11, 6, 10, 0, 0);
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

function makeContest(overrides: Partial<Contest> & { id: string; platform: string; name: string }): Contest {
  const startMs = overrides.startMs ?? NOW + 48 * HOUR;
  const durationSec = overrides.durationSec ?? 2 * HOUR / 1000;
  const endMs = overrides.endMs ?? startMs + durationSec * 1000;
  return {
    id: overrides.id,
    platform: overrides.platform,
    name: overrides.name,
    url: overrides.url ?? "https://example.com/contest",
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec,
    status: overrides.status ?? (nowIsLive(startMs, endMs) ? "live" : "upcoming"),
    kind: overrides.kind ?? "rated",
    confidence: overrides.confidence ?? "confirmed",
    source: overrides.source ?? "official",
  };
}

function nowIsLive(startMs: number, endMs: number): boolean {
  return NOW >= startMs && NOW < endMs;
}

test("excludes ended contests and long-running (>48h or kind=long) from hero", () => {
  const ended = makeContest({
    id: "Codeforces:1",
    platform: "Codeforces",
    name: "Ended Round",
    startMs: NOW - 4 * HOUR,
    endMs: NOW - 1 * HOUR,
    status: "ended",
  });
  const longByKind = makeContest({
    id: "Codeforces:2",
    platform: "Codeforces",
    name: "Long Challenge",
    startMs: NOW - 2 * HOUR,
    endMs: NOW + 10 * 24 * HOUR,
    durationSec: 10 * 24 * 3600,
    kind: "long",
  });
  const longByDuration = makeContest({
    id: "AtCoder:3",
    platform: "AtCoder",
    name: "Marathon Contest",
    startMs: NOW + 30 * MIN,
    durationSec: 49 * 3600,
    kind: "other",
  });
  const normal = makeContest({
    id: "AtCoder:4",
    platform: "AtCoder",
    name: "AtCoder Beginner Contest 488",
    startMs: NOW + 72 * HOUR,
  });

  const res = rankHeroContests([ended, longByKind, longByDuration, normal], { nowMs: NOW });
  assert.equal(res.primary?.id, "AtCoder:4");
  assert.deepEqual(res.secondary, []);
});

test("tier ordering: 0 (live+rated) > 1 (<=60m) > 2 (reminded) > 3 (rated<=24h) > 4 (selected) > 5 (other)", () => {
  const tier5 = makeContest({
    id: "Codeforces:5",
    platform: "Codeforces",
    name: "Codeforces Round 995 (Div. 2)",
    startMs: NOW + 72 * HOUR,
  });
  const tier4 = makeContest({
    id: "AtCoder:4",
    platform: "AtCoder",
    name: "AtCoder Open Round",
    kind: "unrated",
    startMs: NOW + 48 * HOUR,
  });
  const tier3 = makeContest({
    id: "CodeChef:3",
    platform: "CodeChef",
    name: "CodeChef Starters 268",
    startMs: NOW + 12 * HOUR,
    kind: "rated",
  });
  const tier2 = makeContest({
    id: "LeetCode:2",
    platform: "LeetCode",
    name: "Weekly Contest 532",
    startMs: NOW + 96 * HOUR,
    kind: "rated",
  });
  const tier1 = makeContest({
    id: "AtCoder:1",
    platform: "AtCoder",
    name: "AtCoder Beginner Contest 489",
    startMs: NOW + 28 * MIN,
    kind: "unrated",
  });
  const tier0 = makeContest({
    id: "CodeChef:0",
    platform: "CodeChef",
    name: "CodeChef Starters 267",
    startMs: NOW - 20 * MIN,
    endMs: NOW + 100 * MIN,
    kind: "rated",
  });

  const all = [tier5, tier4, tier3, tier2, tier1, tier0];

  const r0 = rankHeroContests(all, {
    nowMs: NOW,
    selectedPlatforms: ["AtCoder"],
    remindedIds: ["LeetCode:2"],
  });
  assert.equal(r0.primary?.id, "CodeChef:0");
  assert.equal(r0.reason, "Live now");
  assert.deepEqual(
    r0.secondary.map((c) => c.id),
    ["AtCoder:1", "LeetCode:2"]
  );

  const r1 = rankHeroContests([tier5, tier4, tier3, tier2, tier1], {
    nowMs: NOW,
    selectedPlatforms: ["AtCoder"],
    remindedIds: ["LeetCode:2"],
  });
  assert.equal(r1.primary?.id, "AtCoder:1");
  assert.equal(r1.reason, "Starts in 28 min");

  const r2 = rankHeroContests([tier5, tier4, tier3, tier2], {
    nowMs: NOW,
    selectedPlatforms: ["AtCoder"],
    remindedIds: ["LeetCode:2"],
  });
  assert.equal(r2.primary?.id, "LeetCode:2");
  assert.equal(r2.reason, "You set a reminder");

  const r3 = rankHeroContests([tier5, tier4, tier3], {
    nowMs: NOW,
    selectedPlatforms: ["AtCoder"],
  });
  assert.equal(r3.primary?.id, "CodeChef:3");
  assert.equal(r3.reason, "Rated · Starters");

  const r4 = rankHeroContests([tier5, tier4], {
    nowMs: NOW,
    selectedPlatforms: ["AtCoder"],
  });
  assert.equal(r4.primary?.id, "AtCoder:4");
});

test("tie-break uses platform weight first, then earliest start", () => {
  const cfLater = makeContest({
    id: "Codeforces:100",
    platform: "Codeforces",
    name: "Codeforces Round 1000 (Div. 2)",
    startMs: NOW + 10 * HOUR,
    kind: "rated",
  });
  const lcEarlier = makeContest({
    id: "LeetCode:101",
    platform: "LeetCode",
    name: "Weekly Contest 532",
    startMs: NOW + 4 * HOUR,
    kind: "rated",
  });
  const lcEvenLater = makeContest({
    id: "LeetCode:102",
    platform: "LeetCode",
    name: "Weekly Contest 533",
    startMs: NOW + 8 * HOUR,
    kind: "rated",
  });

  // Both in Tier 3 (rated within 24h): Codeforces weight (100) > LeetCode weight (90)
  const res = rankHeroContests([lcEarlier, cfLater], { nowMs: NOW });
  assert.equal(res.primary?.id, "Codeforces:100");
  assert.equal(res.reason, "Rated · Div 2");

  // Same platform weight: earliest start wins
  const resSame = rankHeroContests([lcEvenLater, lcEarlier], { nowMs: NOW });
  assert.equal(resSame.primary?.id, "LeetCode:101");
});

test("demotes Kotlin Heroes, ICPC challenges, and gym contests below normal hero contests", () => {
  const kotlinSoon = makeContest({
    id: "Codeforces:2282",
    platform: "Codeforces",
    name: "Kotlin Heroes: Episode 15",
    startMs: NOW + 20 * MIN,
    kind: "unrated",
  });
  const gymSoon = makeContest({
    id: "Codeforces:999",
    platform: "Codeforces",
    name: "2026 Regional Gym Mirror",
    startMs: NOW + 25 * MIN,
    kind: "unrated",
  });
  const realLater = makeContest({
    id: "AtCoder:abc488",
    platform: "AtCoder",
    name: "AtCoder Beginner Contest 488",
    startMs: NOW + 48 * HOUR,
    kind: "rated",
  });

  const res = rankHeroContests([kotlinSoon, gymSoon, realLater], { nowMs: NOW });
  assert.equal(res.primary?.id, "AtCoder:abc488");
  assert.deepEqual(res.secondary, []);
});
