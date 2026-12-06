import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Contest } from "../app/types";
import {
  contestToSlug,
  findClashingContests,
  findContestBySlug,
} from "../lib/contest-slug";
import { computeTension } from "../lib/motion";

function makeContest(overrides: Partial<Contest> = {}): Contest {
  const startMs = overrides.startMs ?? 1_800_000_000_000;
  const durationSec = overrides.durationSec ?? 7200;
  const endMs = overrides.endMs ?? startMs + durationSec * 1000;
  return {
    id: "codeforces.com:2075",
    platform: "Codeforces",
    name: "Codeforces Round 1010",
    url: "https://codeforces.com/contest/2075",
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec,
    status: "upcoming",
    kind: "rated",
    confidence: "confirmed",
    source: "official",
    ...overrides,
  };
}

describe("contestToSlug & findContestBySlug", () => {
  it("produces clean, CSS-safe slugs starting with a letter", () => {
    const cf = makeContest({ id: "codeforces.com:2075", platform: "Codeforces" });
    const lc = makeContest({ id: "leetcode.com:weekly-contest-492", platform: "LeetCode" });
    const cc = makeContest({ id: "codechef.com:START215", platform: "CodeChef" });

    assert.equal(contestToSlug(cf), "cf-2075");
    assert.equal(contestToSlug(lc), "lc-weekly-contest-492");
    assert.equal(contestToSlug(cc), "cc-start215");
    assert.match(contestToSlug(cf), /^[a-z][a-z0-9-]*$/);
  });

  it("resolves contests by slug case-insensitively and by raw id fallback", () => {
    const c1 = makeContest({ id: "Codeforces:2295", platform: "Codeforces" });
    const c2 = makeContest({ id: "AtCoder:abc488", platform: "AtCoder" });
    assert.equal(findContestBySlug([c1, c2], contestToSlug(c1)), c1);
    assert.equal(findContestBySlug([c1, c2], contestToSlug(c2).toUpperCase()), c2);
    assert.equal(findContestBySlug([c1, c2], encodeURIComponent(c1.id)), c1);
    assert.equal(findContestBySlug([c1, c2], "missing-slug"), undefined);
  });
});

describe("findClashingContests", () => {
  it("detects overlapping short contests and ignores long-running (>48h) challenges", () => {
    const now = 1_800_000_000_000;
    const cf = makeContest({ id: "cf:1", startMs: now, durationSec: 7200 });
    const ac = makeContest({ id: "ac:1", platform: "AtCoder", startMs: now + 3600_000, durationSec: 6000 });
    const later = makeContest({ id: "lc:1", platform: "LeetCode", startMs: now + 10 * 3600_000, durationSec: 5400 });
    const longOne = makeContest({
      id: "he:1",
      platform: "HackerEarth",
      kind: "long",
      startMs: now - 3600_000,
      durationSec: 14 * 86400,
    });

    const clashes = findClashingContests(cf, [cf, ac, later, longOne]);
    assert.deepEqual(clashes.map((c) => c.id), ["ac:1"]);
  });
});

describe("computeTension", () => {
  it("scales smoothly from 0 far away -> pulsing <1h -> 1.0 when live", () => {
    const now = 1_800_000_000_000;
    const far = makeContest({ id: "cf:far", startMs: now + 12 * 3600_000 });
    assert.equal(computeTension([far], now), 0);

    const thirtyMin = makeContest({ id: "cf:30m", startMs: now + 30 * 60_000 });
    const t30 = computeTension([thirtyMin], now);
    assert.ok(t30 > 0.25 && t30 < 0.7);

    const fiveMin = makeContest({ id: "cf:5m", startMs: now + 5 * 60_000 });
    const t5 = computeTension([fiveMin], now);
    assert.ok(t5 > 0.7 && t5 < 1);

    const live = makeContest({ id: "cf:live", startMs: now - 60_000, durationSec: 3600 });
    assert.equal(computeTension([live], now), 1);
  });
});
