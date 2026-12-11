import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDeterministicPreviousThree,
  detectContestSeries,
  selectCodeforcesPreviousThree,
} from "../lib/previous-contests";

const NOW_MS = Date.UTC(2026, 11, 11, 12, 0, 0);

test("detectContestSeries identifies CodeChef, LeetCode, AtCoder, and Codeforces divisions without false positives", () => {
  assert.deepEqual(detectContestSeries("CodeChef", "CodeChef Starters 227 (Rated)"), {
    platform: "CodeChef",
    series: "Starters",
    number: 227,
  });
  assert.deepEqual(detectContestSeries("CodeChef", "CodeChef Lunchtime 110"), {
    platform: "CodeChef",
    series: "Lunchtime",
    number: 110,
  });
  assert.deepEqual(detectContestSeries("LeetCode", "Biweekly Contest 198"), {
    platform: "LeetCode",
    series: "Biweekly",
    number: 198,
  });
  assert.deepEqual(detectContestSeries("LeetCode", "Weekly Contest 532"), {
    platform: "LeetCode",
    series: "Weekly",
    number: 532,
  });
  assert.deepEqual(detectContestSeries("AtCoder", "AtCoder Beginner Contest 488"), {
    platform: "AtCoder",
    series: "ABC",
    number: 488,
  });
  assert.deepEqual(detectContestSeries("AtCoder", "AtCoder Regular Contest 190"), {
    platform: "AtCoder",
    series: "ARC",
    number: 190,
  });
  assert.deepEqual(detectContestSeries("AtCoder", "AtCoder Grand Contest 080"), {
    platform: "AtCoder",
    series: "AGC",
    number: 80,
  });

  assert.equal(
    detectContestSeries("Codeforces", "Educational Codeforces Round 185 (Rated for Div. 2)").series,
    "Educational"
  );
  assert.equal(detectContestSeries("Codeforces", "Codeforces Global Round 31").series, "Global Round");
  assert.equal(detectContestSeries("Codeforces", "Codeforces Round 990 (Div. 1 + Div. 2)").series, "Div. 1 + Div. 2");
  assert.equal(detectContestSeries("Codeforces", "Codeforces Round 999 (Div. 3)").series, "Div. 3");
  assert.equal(detectContestSeries("Codeforces", "Codeforces Round 998 (Div. 4)").series, "Div. 4");
  assert.equal(detectContestSeries("HackerRank", "HackFest").series, null);
});

test("selectCodeforcesPreviousThree returns exact 3 newest finished same-division rounds and labels fallback if <3 exist", () => {
  const nowSec = Math.floor(NOW_MS / 1000);
  const raw = [
    // Future / BEFORE contest must be ignored
    { id: 2300, name: "Codeforces Round 1010 (Div. 3)", phase: "BEFORE", startTimeSeconds: nowSec + 3600, durationSeconds: 7200 },
    // Div 3 finished rounds
    { id: 2290, name: "Codeforces Round 1005 (Div. 3)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 3, durationSeconds: 7200 },
    { id: 2285, name: "Codeforces Round 1002 (Div. 3)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 10, durationSeconds: 7200 },
    { id: 2280, name: "Codeforces Round 999 (Div. 3)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 17, durationSeconds: 7200 },
    { id: 2270, name: "Codeforces Round 990 (Div. 3)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 24, durationSeconds: 7200 },
    // Only 1 Div. 4 finished round + some Div 2 rounds for fallback check
    { id: 2292, name: "Codeforces Round 1006 (Div. 4)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 2, durationSeconds: 7200 },
    { id: 2291, name: "Codeforces Round 1007 (Div. 2)", phase: "FINISHED", startTimeSeconds: nowSec - 86400 * 4, durationSeconds: 7200 },
  ];

  const div3Prev = selectCodeforcesPreviousThree(raw, "Codeforces Round 1010 (Div. 3)", NOW_MS);
  assert.equal(div3Prev.length, 3);
  assert.deepEqual(
    div3Prev.map((x) => x.id),
    ["Codeforces:2290", "Codeforces:2285", "Codeforces:2280"]
  );
  assert.ok(div3Prev.every((x) => x.endMs < NOW_MS && !x.isFallback));
  assert.equal(div3Prev[0].problemsUrl, "https://codeforces.com/contest/2290/problems");

  // Div. 4 only has 1 finished round -> fills remaining 2 from latest finished other divisions & sets isFallback: true
  const div4Prev = selectCodeforcesPreviousThree(raw, "Codeforces Round 1011 (Div. 4)", NOW_MS);
  assert.equal(div4Prev.length, 3);
  assert.equal(div4Prev[0].id, "Codeforces:2292");
  assert.equal(div4Prev[0].isFallback, false);
  assert.equal(div4Prev[1].isFallback, true);
  assert.equal(div4Prev[2].isFallback, true);
});

test("buildDeterministicPreviousThree returns Starters N-1..N-3, LeetCode Weekly, AtCoder ABC with verified URLs and unsupported state for others", () => {
  const star = buildDeterministicPreviousThree("CodeChef", "Starters 227", NOW_MS + 86400_000, NOW_MS);
  assert.equal(star.supported, true);
  assert.equal(star.items.length, 3);
  assert.deepEqual(
    star.items.map((i) => i.contestUrl),
    [
      "https://www.codechef.com/START226",
      "https://www.codechef.com/START225",
      "https://www.codechef.com/START224",
    ]
  );
  assert.ok(star.items[0].startMs > star.items[1].startMs);
  assert.ok(star.items.every((i) => i.endMs < NOW_MS));

  const abc = buildDeterministicPreviousThree("AtCoder", "AtCoder Beginner Contest 488", NOW_MS + 86400_000, NOW_MS);
  assert.equal(abc.supported, true);
  assert.equal(abc.items.length, 3);
  assert.equal(abc.items[0].contestUrl, "https://atcoder.jp/contests/abc487");
  assert.equal(abc.items[0].problemsUrl, "https://atcoder.jp/contests/abc487/tasks");

  const hr = buildDeterministicPreviousThree("HackerRank", "HackerRank Monthly", NOW_MS + 86400_000, NOW_MS);
  assert.equal(hr.supported, false);
  assert.equal(hr.items.length, 0);
  assert.match(hr.message ?? "", /Previous contests not available for HackerRank/i);
});
