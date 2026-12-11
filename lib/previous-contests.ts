import { BIWEEK_MS, DAY_MS, WEEK_MS, isVerifiedDirectUrl, parseUtcTimestampMs } from "@/lib/contests";

export type CodeforcesSeries =
  | "Div. 1 + Div. 2"
  | "Div. 1"
  | "Div. 2"
  | "Div. 3"
  | "Div. 4"
  | "Educational"
  | "Global Round"
  | "general";

export type ContestSeriesInfo =
  | { platform: "Codeforces"; series: CodeforcesSeries; number: number | null }
  | {
      platform: "CodeChef";
      series: "Starters" | "Lunchtime" | "Cook-Off" | null;
      number: number | null;
    }
  | { platform: "LeetCode"; series: "Weekly" | "Biweekly" | null; number: number | null }
  | { platform: "AtCoder"; series: "ABC" | "ARC" | "AGC" | null; number: number | null }
  | { platform: string; series: null; number: number | null };

export interface PreviousContestItem {
  id: string;
  title: string;
  platform: string;
  series: string;
  isFallback?: boolean;
  startMs: number;
  endMs: number;
  contestUrl: string;
  problemsUrl: string | null;
}

export interface PreviousContestsResult {
  supported: boolean;
  seriesLabel: string | null;
  items: PreviousContestItem[];
  message?: string;
}

export interface RawFinishedCodeforcesContest {
  id: number;
  name: string;
  phase: string;
  startTimeSeconds: number;
  durationSeconds: number;
}

export interface RawPastAggregatorContest {
  id: number;
  event: string;
  href: string;
  start: string;
  end: string;
  duration: number;
  resource?: string | { name?: string };
}

/**
 * Extracts exact contest series + round number cleanly without confusing Weekly vs Biweekly
 * or Div. 1 vs Div. 1 + Div. 2.
 */
export function detectContestSeries(platform: string, name: string): ContestSeriesInfo {
  if (platform === "Codeforces") {
    const roundMatch = name.match(/Round\s*#?\s*(\d+)/i);
    const number = roundMatch ? Number(roundMatch[1]) : null;

    if (/educational\s+codeforces\s+round/i.test(name)) {
      return { platform: "Codeforces", series: "Educational", number };
    }
    if (/codeforces\s+global\s+round/i.test(name)) {
      return { platform: "Codeforces", series: "Global Round", number };
    }
    if (/div\.?\s*1\s*\+\s*(?:div\.?\s*)?2/i.test(name)) {
      return { platform: "Codeforces", series: "Div. 1 + Div. 2", number };
    }
    if (/\bdiv\.?\s*4\b/i.test(name)) {
      return { platform: "Codeforces", series: "Div. 4", number };
    }
    if (/\bdiv\.?\s*3\b/i.test(name)) {
      return { platform: "Codeforces", series: "Div. 3", number };
    }
    if (/\bdiv\.?\s*2\b/i.test(name)) {
      return { platform: "Codeforces", series: "Div. 2", number };
    }
    if (/\bdiv\.?\s*1\b/i.test(name)) {
      return { platform: "Codeforces", series: "Div. 1", number };
    }
    return { platform: "Codeforces", series: "general", number };
  }

  if (platform === "CodeChef") {
    const starters = name.match(/\bStarters\s*#?\s*(\d+)\b/i);
    if (starters) {
      return { platform: "CodeChef", series: "Starters", number: Number(starters[1]) };
    }
    const lunchtime = name.match(/\bLunchtime\s*#?\s*(\d+)\b/i);
    if (lunchtime) {
      return { platform: "CodeChef", series: "Lunchtime", number: Number(lunchtime[1]) };
    }
    const cookOff = name.match(/\bCook[- ]?Off\s*#?\s*(\d+)\b/i);
    if (cookOff) {
      return { platform: "CodeChef", series: "Cook-Off", number: Number(cookOff[1]) };
    }
    return { platform: "CodeChef", series: null, number: null };
  }

  if (platform === "LeetCode") {
    const biweekly = name.match(/\bBiweekly\s+Contest\s*#?\s*(\d+)\b/i);
    if (biweekly) {
      return { platform: "LeetCode", series: "Biweekly", number: Number(biweekly[1]) };
    }
    const weekly = name.match(/\bWeekly\s+Contest\s*#?\s*(\d+)\b/i);
    if (weekly) {
      return { platform: "LeetCode", series: "Weekly", number: Number(weekly[1]) };
    }
    return { platform: "LeetCode", series: null, number: null };
  }

  if (platform === "AtCoder") {
    const abc = name.match(/(?:AtCoder\s+Beginner\s+Contest|\bABC)\s*#?\s*(\d+)\b/i);
    if (abc) {
      return { platform: "AtCoder", series: "ABC", number: Number(abc[1]) };
    }
    const arc = name.match(/(?:AtCoder\s+Regular\s+Contest|\bARC)\s*#?\s*(\d+)\b/i);
    if (arc) {
      return { platform: "AtCoder", series: "ARC", number: Number(arc[1]) };
    }
    const agc = name.match(/(?:AtCoder\s+Grand\s+Contest|\bAGC)\s*#?\s*(\d+)\b/i);
    if (agc) {
      return { platform: "AtCoder", series: "AGC", number: Number(agc[1]) };
    }
    return { platform: "AtCoder", series: null, number: null };
  }

  return { platform, series: null, number: null };
}

/**
 * Pure selection of 3 latest COMPLETED Codeforces contests in the same division/series,
 * falling back to latest finished Codeforces rounds only if fewer than 3 match.
 */
export function selectCodeforcesPreviousThree(
  rawList: RawFinishedCodeforcesContest[],
  targetName: string,
  nowMs: number,
  excludeContestId?: string
): PreviousContestItem[] {
  const targetInfo = detectContestSeries("Codeforces", targetName);
  const excludeNum = excludeContestId?.match(/Codeforces:(\d+)$/)?.[1];

  const finished = rawList
    .filter((c) => {
      if (c.phase !== "FINISHED") return false;
      if (excludeNum && String(c.id) === excludeNum) return false;
      const endMs = (c.startTimeSeconds + c.durationSeconds) * 1000;
      return endMs < nowMs;
    })
    .sort((a, b) => b.startTimeSeconds - a.startTimeSeconds);

  const sameSeries: PreviousContestItem[] = [];
  const otherFinished: RawFinishedCodeforcesContest[] = [];

  for (const c of finished) {
    const info = detectContestSeries("Codeforces", c.name);
    if (
      targetInfo.platform === "Codeforces" &&
      targetInfo.series !== "general" &&
      info.series === targetInfo.series
    ) {
      if (sameSeries.length < 3) {
        sameSeries.push({
          id: `Codeforces:${c.id}`,
          title: c.name,
          platform: "Codeforces",
          series: info.series ?? "Rated",
          isFallback: false,
          startMs: c.startTimeSeconds * 1000,
          endMs: (c.startTimeSeconds + c.durationSeconds) * 1000,
          contestUrl: `https://codeforces.com/contest/${c.id}`,
          problemsUrl: `https://codeforces.com/contest/${c.id}/problems`,
        });
      }
    } else {
      otherFinished.push(c);
    }
  }

  if (sameSeries.length >= 3) {
    return sameSeries.slice(0, 3);
  }

  for (const c of otherFinished) {
    if (sameSeries.length >= 3) break;
    const info = detectContestSeries("Codeforces", c.name);
    const isTargetGeneral =
      targetInfo.platform === "Codeforces" && targetInfo.series === "general";
    sameSeries.push({
      id: `Codeforces:${c.id}`,
      title: c.name,
      platform: "Codeforces",
      series: !info.series || info.series === "general" ? "Rated" : info.series,
      isFallback: !isTargetGeneral,
      startMs: c.startTimeSeconds * 1000,
      endMs: (c.startTimeSeconds + c.durationSeconds) * 1000,
      contestUrl: `https://codeforces.com/contest/${c.id}`,
      problemsUrl: `https://codeforces.com/contest/${c.id}/problems`,
    });
  }

  return sameSeries.slice(0, 3);
}

/**
 * Builds deterministic previous-3 rounds for numbered series (CodeChef Starters, LeetCode Weekly/Biweekly,
 * AtCoder ABC/ARC/AGC), strictly verified before `nowMs` and newest-first.
 */
export function buildDeterministicPreviousThree(
  platform: string,
  contestName: string,
  anchorStartMs: number,
  nowMs: number,
  realPastMatches: RawPastAggregatorContest[] = []
): PreviousContestsResult {
  const info = detectContestSeries(platform, contestName);

  // Merge real past aggregator items (newest first, strictly ended < nowMs)
  const realMatchingItems: PreviousContestItem[] = [];
  const seenIds = new Set<string>();

  const pastSorted = [...realPastMatches]
    .map((raw) => {
      const startMs = parseUtcTimestampMs(raw.start);
      const endMs = parseUtcTimestampMs(raw.end) || startMs + (raw.duration || 0) * 1000;
      const slug = raw.href?.split("/").filter(Boolean).pop() ?? String(raw.id);
      return { raw, startMs, endMs, slug };
    })
    .filter(({ endMs }) => endMs > 0 && endMs < nowMs)
    .sort((a, b) => b.startMs - a.startMs);

  for (const { raw, startMs, endMs, slug } of pastSorted) {
    const rawInfo = detectContestSeries(platform, raw.event);
    if (info.series && rawInfo.series !== info.series) continue;
    if (info.number !== null && rawInfo.number !== null && rawInfo.number >= info.number) continue;

    let contestUrl = "";
    let problemsUrl: string | null = null;
    if (platform === "AtCoder") {
      contestUrl = `https://atcoder.jp/contests/${slug}`;
      problemsUrl = `https://atcoder.jp/contests/${slug}/tasks`;
    } else if (platform === "CodeChef") {
      contestUrl = `https://www.codechef.com/${slug.toUpperCase()}`;
    } else if (platform === "LeetCode") {
      contestUrl = `https://leetcode.com/contest/${slug}`;
    }

    if (!contestUrl || !isVerifiedDirectUrl(platform, contestUrl)) continue;
    const itemId = `${platform}:${slug}`;
    if (seenIds.has(itemId)) continue;
    seenIds.add(itemId);

    realMatchingItems.push({
      id: itemId,
      title: raw.event,
      platform,
      series: rawInfo.series ?? info.series ?? platform,
      startMs,
      endMs,
      contestUrl,
      problemsUrl,
    });
    if (realMatchingItems.length >= 3) {
      return {
        supported: true,
        seriesLabel: info.series,
        items: realMatchingItems.slice(0, 3),
      };
    }
  }

  // Deterministic series extrapolation for known numbered series when < 3 real past rows came back
  if (info.number !== null && info.number > 1) {
    if (platform === "CodeChef" && info.series === "Starters") {
      const baseAnchor = anchorStartMs > 0 ? anchorStartMs : nowMs + DAY_MS;
      const durMs = 2 * 3600_000;
      for (let step = 1; step <= 5 && realMatchingItems.length < 3; step++) {
        const num = info.number - step;
        if (num < 1) break;
        const estStart = Math.min(baseAnchor - step * WEEK_MS, nowMs - step * WEEK_MS - durMs);
        const estEnd = estStart + durMs;
        if (estEnd >= nowMs) continue;
        const id = `CodeChef:START${num}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        realMatchingItems.push({
          id,
          title: `Starters ${num}`,
          platform: "CodeChef",
          series: "Starters",
          startMs: estStart,
          endMs: estEnd,
          contestUrl: `https://www.codechef.com/START${num}`,
          problemsUrl: null,
        });
      }
      return {
        supported: true,
        seriesLabel: "Starters",
        items: realMatchingItems.sort((a, b) => b.startMs - a.startMs).slice(0, 3),
      };
    }

    if (platform === "LeetCode" && (info.series === "Weekly" || info.series === "Biweekly")) {
      const isBiweekly = info.series === "Biweekly";
      const cadenceMs = isBiweekly ? BIWEEK_MS : WEEK_MS;
      const slugPrefix = isBiweekly ? "biweekly-contest" : "weekly-contest";
      const durMs = 90 * 60_000;
      const baseAnchor = anchorStartMs > 0 ? anchorStartMs : nowMs + DAY_MS;

      for (let step = 1; step <= 5 && realMatchingItems.length < 3; step++) {
        const num = info.number - step;
        if (num < 1) break;
        const estStart = Math.min(baseAnchor - step * cadenceMs, nowMs - step * cadenceMs - durMs);
        const estEnd = estStart + durMs;
        if (estEnd >= nowMs) continue;
        const id = `LeetCode:${slugPrefix}-${num}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        realMatchingItems.push({
          id,
          title: `${info.series} Contest ${num}`,
          platform: "LeetCode",
          series: info.series ?? "Rated",
          startMs: estStart,
          endMs: estEnd,
          contestUrl: `https://leetcode.com/contest/${slugPrefix}-${num}`,
          problemsUrl: null,
        });
      }
      return {
        supported: true,
        seriesLabel: info.series,
        items: realMatchingItems.sort((a, b) => b.startMs - a.startMs).slice(0, 3),
      };
    }

    if (platform === "AtCoder" && (info.series === "ABC" || info.series === "ARC" || info.series === "AGC")) {
      const prefix = info.series.toLowerCase();
      const cadenceMs = info.series === "ABC" ? WEEK_MS : 2 * WEEK_MS;
      const durMs = info.series === "ABC" ? 100 * 60_000 : 120 * 60_000;
      const baseAnchor = anchorStartMs > 0 ? anchorStartMs : nowMs + DAY_MS;

      for (let step = 1; step <= 5 && realMatchingItems.length < 3; step++) {
        const num = info.number - step;
        if (num < 1) break;
        const estStart = Math.min(baseAnchor - step * cadenceMs, nowMs - step * cadenceMs - durMs);
        const estEnd = estStart + durMs;
        if (estEnd >= nowMs) continue;
        const code = `${prefix}${num}`;
        const id = `AtCoder:${code}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        realMatchingItems.push({
          id,
          title: `${info.series} ${num}`,
          platform: "AtCoder",
          series: info.series ?? "Rated",
          startMs: estStart,
          endMs: estEnd,
          contestUrl: `https://atcoder.jp/contests/${code}`,
          problemsUrl: `https://atcoder.jp/contests/${code}/tasks`,
        });
      }
      return {
        supported: true,
        seriesLabel: info.series,
        items: realMatchingItems.sort((a, b) => b.startMs - a.startMs).slice(0, 3),
      };
    }
  }

  // Fallback for real matches without numbered pattern (e.g. Lunchtime/Cook-Off when Clist has past entries)
  if (realMatchingItems.length > 0) {
    return {
      supported: true,
      seriesLabel: info.series,
      items: realMatchingItems.slice(0, 3),
    };
  }

  return {
    supported: false,
    seriesLabel: info.series,
    items: [],
    message: `Previous contests not available for ${platform}.`,
  };
}
