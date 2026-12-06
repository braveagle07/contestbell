import test from "node:test";
import assert from "node:assert/strict";
import {
  FALLBACK_CODECHEF_STARTERS_ANCHOR,
  FALLBACK_LEETCODE_BIWEEKLY_ANCHOR,
  FALLBACK_LEETCODE_WEEKLY_ANCHOR,
  WEEK_MS,
  generateEstimatedContests,
  isVerifiedDirectUrl,
  mergeAndDedupeContests,
  normalizeAggregatorContest,
  normalizeCodeforcesContest,
  ScheduleSnapshotEntry,
} from "../lib/contests";

test("fallback anchors extrapolate whole weeks accurately and never fabricate deep links", () => {
  // Choose nowMs = Mon 7 Dec 2026 00:00 UTC
  const nowMs = Date.UTC(2026, 11, 7, 0, 0, 0);
  const estimates = generateEstimatedContests([], nowMs, 2);

  const cc = estimates.filter((c) => c.platform === "CodeChef");
  const lcWeekly = estimates.filter((c) => c.platform === "LeetCode" && !/biweekly/i.test(c.name));
  const lcBiweekly = estimates.filter((c) => c.platform === "LeetCode" && /biweekly/i.test(c.name));

  assert.equal(cc.length, 2);
  assert.equal(lcWeekly.length, 2);
  assert.equal(lcBiweekly.length, 1);

  // Wed 9 Dec 2026 14:30 UTC (20:00 IST) is 68 weeks after Starters 200 (20 Aug 2025)
  const expectedCcStart = Date.UTC(2026, 11, 9, 14, 30, 0);
  assert.equal(cc[0].startMs, expectedCcStart);
  assert.equal(cc[0].name, "CodeChef Starters 268");
  assert.equal(cc[0].durationSec, 3 * 3600);
  assert.equal(cc[0].confidence, "estimated");
  assert.equal(cc[0].url, "https://www.codechef.com/contests");
  assert.equal(cc[1].name, "CodeChef Starters 269");
  assert.equal(cc[1].startMs, expectedCcStart + WEEK_MS);

  // Sun 13 Dec 2026 02:30 UTC (08:00 IST) is 42 weeks after Weekly 490 (22 Feb 2026)
  const expectedLcStart = Date.UTC(2026, 11, 13, 2, 30, 0);
  assert.equal(lcWeekly[0].startMs, expectedLcStart);
  assert.equal(lcWeekly[0].name, "Weekly Contest 532");
  assert.equal(lcWeekly[0].durationSec, 90 * 60);
  assert.equal(lcWeekly[0].confidence, "estimated");
  assert.equal(lcWeekly[0].url, "https://leetcode.com/contest/");
  assert.equal(lcWeekly[1].name, "Weekly Contest 533");

  // Sat 19 Dec 2026 14:30 UTC (20:00 IST) is Biweekly 198 fallback anchor (1h30m)
  assert.equal(lcBiweekly[0].name, "Biweekly Contest 198");
  assert.equal(lcBiweekly[0].startMs, Date.UTC(2026, 11, 19, 14, 30, 0));
  assert.equal(lcBiweekly[0].durationSec, 90 * 60);
  assert.equal(lcBiweekly[0].confidence, "estimated");
  assert.equal(lcBiweekly[0].url, "https://leetcode.com/contest/");

  // Verify fallback anchor dates themselves
  assert.equal(FALLBACK_CODECHEF_STARTERS_ANCHOR.number, 200);
  assert.equal(FALLBACK_LEETCODE_WEEKLY_ANCHOR.number, 490);
  assert.equal(FALLBACK_LEETCODE_BIWEEKLY_ANCHOR.number, 198);
});

test("derives estimate numbers from latest CONFIRMED contest and replaces confirmed slots", () => {
  const nowMs = Date.UTC(2026, 11, 7, 0, 0, 0);

  // Confirmed Starters 268 (with custom live number/anchor) and Weekly 532
  const confirmedCc = normalizeAggregatorContest(
    {
      id: 72736345,
      event: "Starters 268",
      href: "https://www.codechef.comSTART268",
      start: "2026-12-09T14:30:00",
      end: "2026-12-09T16:30:00",
      duration: 7200,
      resource: "codechef.com",
    },
    nowMs
  )!;

  const confirmedLc = normalizeAggregatorContest(
    {
      id: 72836324,
      event: "Weekly Contest 532",
      href: "https://leetcode.com/contest/weekly-contest-532",
      start: "2026-12-13T02:30:00",
      end: "2026-12-13T04:00:00",
      duration: 5400,
      resource: "leetcode.com",
    },
    nowMs
  )!;

  assert.equal(confirmedCc.url, "https://www.codechef.com/START268");
  assert.equal(confirmedCc.confidence, "confirmed");
  assert.equal(confirmedLc.url, "https://leetcode.com/contest/weekly-contest-532");

  const confirmedBw = normalizeAggregatorContest(
    {
      id: 72836325,
      event: "Biweekly Contest 198",
      href: "https://leetcode.com/contest/biweekly-contest-198",
      start: "2026-12-19T14:30:00",
      end: "2026-12-19T16:00:00",
      duration: 5400,
      resource: "leetcode.com",
    },
    nowMs
  )!;
  assert.equal(confirmedBw.url, "https://leetcode.com/contest/biweekly-contest-198");

  const estimates = generateEstimatedContests([confirmedCc, confirmedLc, confirmedBw], nowMs, 3);
  const ccEst = estimates.filter((c) => c.platform === "CodeChef");
  const lcWeeklyEst = estimates.filter(
    (c) => c.platform === "LeetCode" && !/biweekly/i.test(c.name)
  );
  const lcBwEst = estimates.filter(
    (c) => c.platform === "LeetCode" && /biweekly/i.test(c.name)
  );

  // Slot 0 is already confirmed, so only slots 1 and 2 are estimated
  assert.deepEqual(
    ccEst.map((c) => c.name),
    ["CodeChef Starters 269", "CodeChef Starters 270"]
  );
  assert.deepEqual(
    lcWeeklyEst.map((c) => c.name),
    ["Weekly Contest 533", "Weekly Contest 534"]
  );
  // Confirmed Biweekly 198 suppresses its estimated slot within the 3-week horizon
  assert.equal(lcBwEst.length, 0);
});

test("direct link normalization fixes Codeforces, CodeChef missing slash, LeetCode, AtCoder", () => {
  const nowMs = Date.UTC(2026, 11, 6, 10, 0, 0);

  const cfApi = normalizeCodeforcesContest(
    {
      id: 2295,
      name: "Codeforces Round (Div. 3)",
      phase: "BEFORE",
      startTimeSeconds: Math.floor((nowMs + 3600_000) / 1000),
      durationSeconds: 8100,
    },
    nowMs
  );
  assert.equal(cfApi.id, "Codeforces:2295");
  assert.equal(cfApi.url, "https://codeforces.com/contest/2295");
  assert.equal(cfApi.source, "official");

  const cfAgg = normalizeAggregatorContest(
    {
      id: 73022932,
      event: "Codeforces Round (Div. 3)",
      href: "https://codeforces.com/contests/2295",
      start: new Date(nowMs + 3600_000).toISOString().slice(0, 19),
      end: new Date(nowMs + 3600_000 + 8100_000).toISOString().slice(0, 19),
      duration: 8100,
      resource: "codeforces.com",
    },
    nowMs
  )!;
  assert.equal(cfAgg.id, "Codeforces:2295");
  assert.equal(cfAgg.url, "https://codeforces.com/contest/2295");

  const ccOther = normalizeAggregatorContest(
    {
      id: 72972685,
      event: "Monday Munch - DSA Challenge 032 (Rated)",
      href: "https://www.codechef.comDSAMONDAY032",
      start: "2026-12-07T13:30:00",
      end: "2026-12-07T16:30:00",
      duration: 10800,
      resource: "codechef.com",
    },
    nowMs
  )!;
  assert.equal(ccOther.url, "https://www.codechef.com/DSAMONDAY032");

  const ac = normalizeAggregatorContest(
    {
      id: 72441600,
      event: "AtCoder Beginner Contest 488",
      href: "https://atcoder.jp/contests/abc488",
      start: "2026-12-12T12:00:00",
      end: "2026-12-12T13:40:00",
      duration: 6000,
      resource: "atcoder.jp",
    },
    nowMs
  )!;
  assert.equal(ac.url, "https://atcoder.jp/contests/abc488");

  // Strict link enforcement: missing direct ID/URL must produce "", NEVER a platform homepage or Clist ID
  const cfNoId = normalizeAggregatorContest(
    {
      id: 98765432,
      event: "Codeforces Mystery Round",
      href: "https://codeforces.com/contests",
      start: new Date(nowMs + 3600_000).toISOString().slice(0, 19),
      end: new Date(nowMs + 7200_000).toISOString().slice(0, 19),
      duration: 3600,
      resource: "codeforces.com",
    },
    nowMs
  )!;
  assert.equal(cfNoId.url, "");

  const ccHomepage = normalizeAggregatorContest(
    {
      id: 98765433,
      event: "CodeChef Mystery Event",
      href: "https://www.codechef.com/contests",
      start: new Date(nowMs + 3600_000).toISOString().slice(0, 19),
      end: new Date(nowMs + 7200_000).toISOString().slice(0, 19),
      duration: 3600,
      resource: "codechef.com",
    },
    nowMs
  )!;
  assert.equal(ccHomepage.url, "");

  assert.match(cfApi.url, /^https:\/\/codeforces\.com\/contest\/\d+$/);
  assert.match(ccOther.url, /^https:\/\/www\.codechef\.com\/(START\d+|[A-Za-z0-9_-]+)$/);
  assert.equal(isVerifiedDirectUrl("Codeforces", cfApi.url), true);
  assert.equal(isVerifiedDirectUrl("Codeforces", "https://codeforces.com"), false);
  assert.equal(
    isVerifiedDirectUrl("LeetCode", "https://leetcode.com/contest/biweekly-contest-198"),
    true
  );
});

test("dedupes across sources, sets rescheduled:true on start change, drops ended, keeps live", () => {
  const nowMs = Date.UTC(2026, 11, 6, 12, 0, 0);

  const cfOfficial = normalizeCodeforcesContest(
    {
      id: 2295,
      name: "Codeforces Round 999 (Div. 3)",
      phase: "BEFORE",
      startTimeSeconds: Math.floor((nowMs + 7200_000) / 1000),
      durationSeconds: 7200,
    },
    nowMs
  );
  const cfAggregatorDup = normalizeAggregatorContest(
    {
      id: 999001,
      event: "Codeforces Round 999 (Div. 3)",
      href: "https://codeforces.com/contests/2295",
      start: new Date(nowMs + 7200_000).toISOString().slice(0, 19),
      end: new Date(nowMs + 14400_000).toISOString().slice(0, 19),
      duration: 7200,
      resource: "codeforces.com",
    },
    nowMs
  )!;
  const liveContest = normalizeCodeforcesContest(
    {
      id: 2286,
      name: "Live Round",
      phase: "CODING",
      startTimeSeconds: Math.floor((nowMs - 1800_000) / 1000),
      durationSeconds: 3600,
    },
    nowMs
  );
  const endedContest = normalizeCodeforcesContest(
    {
      id: 2200,
      name: "Ended Round",
      phase: "FINISHED",
      startTimeSeconds: Math.floor((nowMs - 7200_000) / 1000),
      durationSeconds: 3600,
    },
    nowMs
  );

  const prev = new Map<string, ScheduleSnapshotEntry>([
    ["Codeforces:2295", { startMs: nowMs + 3600_000 }], // shifted by +1h
  ]);

  const merged = mergeAndDedupeContests(
    [cfAggregatorDup, cfOfficial, liveContest, endedContest],
    prev,
    nowMs
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "Codeforces:2286");
  assert.equal(merged[0].status, "live");
  assert.equal(merged[1].id, "Codeforces:2295");
  assert.equal(merged[1].source, "official");
  assert.equal(merged[1].rescheduled, true);
});
