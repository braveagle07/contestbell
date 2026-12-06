import { ApiResponse, Contest } from "@/app/types";
import {
  generateEstimatedContests,
  mergeAndDedupeContests,
  normalizeAggregatorContest,
  normalizeCodeforcesContest,
  RawAggregatorContest,
  RawCodeforcesContest,
  ScheduleSnapshotEntry,
} from "@/lib/contests";

const UPSTREAM_MIN_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes (10 req/min limit, never more often than every 5 min)
const ERROR_RETRY_TTL_MS = 60 * 1000; // avoid poisoning cache for 5 min if no prior good data

const AGGREGATOR_RESOURCES = [
  "codeforces.com",
  "codechef.com",
  "leetcode.com",
  "atcoder.jp",
  "hackerrank.com",
  "hackerearth.com",
  "topcoder.com",
  "practice.geeksforgeeks.org",
  "geeksforgeeks.org",
];

interface CachedState {
  data: ApiResponse;
  expiresAt: number;
  lastGoodPrimary: Contest[];
  lastGoodSupplemental: Contest[];
}

let cacheState: CachedState | null = null;
let lastAggregatorAttemptAt = 0;
let inflightRequest: Promise<ApiResponse> | null = null;
const scheduleHistory = new Map<string, ScheduleSnapshotEntry>();

async function fetchCodeforces(): Promise<{
  contests: Contest[];
  status: "ok" | "error" | "no-data";
}> {
  try {
    const res = await fetch("https://codeforces.com/api/contest.list", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return { contests: [], status: "error" };

    const json = (await res.json()) as {
      status?: string;
      result?: RawCodeforcesContest[];
    };
    if (json.status !== "OK" || !Array.isArray(json.result)) {
      return { contests: [], status: "error" };
    }

    const nowMs = Date.now();
    const active = json.result.filter(
      (c) => c.phase === "BEFORE" || c.phase === "CODING"
    );
    const contests = active.map((c) => normalizeCodeforcesContest(c, nowMs));

    return { contests, status: contests.length > 0 ? "ok" : "no-data" };
  } catch (err) {
    console.error(
      "[ContestBell] Primary source fetch failed:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return { contests: [], status: "error" };
  }
}

async function fetchAggregator(): Promise<{
  contests: Contest[];
  status: "ok" | "error" | "unavailable";
}> {
  const username = process.env.CLIST_USERNAME;
  const apiKey = process.env.CLIST_API_KEY;

  if (!username || !apiKey) {
    return { contests: [], status: "unavailable" };
  }

  const nowMs = Date.now();
  // Enforce >= 5 min minimum interval between upstream aggregator requests
  if (
    cacheState &&
    nowMs - lastAggregatorAttemptAt < UPSTREAM_MIN_INTERVAL_MS &&
    cacheState.lastGoodSupplemental.length > 0
  ) {
    return { contests: cacheState.lastGoodSupplemental, status: "ok" };
  }
  lastAggregatorAttemptAt = nowMs;

  try {
    const headers = {
      Authorization: `ApiKey ${username}:${apiKey}`,
    };

    const collected: RawAggregatorContest[] = [];
    const params = new URLSearchParams({
      resource__in: AGGREGATOR_RESOURCES.join(","),
      upcoming: "true",
      order_by: "start",
      limit: "200",
      format: "json",
    });

    let nextUrl: string | null = `https://clist.by/api/v4/contest/?${params}`;
    let pages = 0;

    while (nextUrl && pages < 3) {
      pages++;
      const res = await fetch(nextUrl, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        console.error(`[ContestBell] Supplemental source error: ${res.status}`);
        return { contests: [], status: "error" };
      }

      const json = (await res.json()) as {
        meta?: { next?: string | null };
        objects?: RawAggregatorContest[];
      };

      const objects = Array.isArray(json.objects) ? json.objects : [];
      collected.push(...objects);

      // Clist sets meta.next even when fewer than `limit` rows are returned; stop if page wasn't full.
      if (objects.length < 200 || !json.meta?.next) {
        nextUrl = null;
      } else {
        nextUrl = json.meta.next.startsWith("http")
          ? json.meta.next
          : `https://clist.by${json.meta.next}`;
      }
    }

    const contests: Contest[] = [];
    const parseNow = Date.now();
    for (const raw of collected) {
      const normalized = normalizeAggregatorContest(raw, parseNow);
      if (normalized) contests.push(normalized);
    }

    return { contests, status: "ok" };
  } catch (err) {
    console.error(
      "[ContestBell] Supplemental source error:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return { contests: [], status: "error" };
  }
}

export async function getContestsSnapshot(forceRefresh = false): Promise<ApiResponse> {
  const nowMs = Date.now();

  if (!forceRefresh && cacheState && cacheState.expiresAt > nowMs) {
    // Recompute live/upcoming status and serverTime from current clock without hitting upstream
    const refreshed = mergeAndDedupeContests(cacheState.data.contests, scheduleHistory, nowMs);
    return {
      ...cacheState.data,
      contests: refreshed,
      serverTime: nowMs,
    };
  }

  if (inflightRequest) {
    return inflightRequest;
  }

  inflightRequest = (async () => {
    try {
      const [primaryResult, supplementalResult] = await Promise.all([
        fetchCodeforces(),
        fetchAggregator(),
      ]);

      const primaryContests =
        primaryResult.status === "error" && cacheState?.lastGoodPrimary.length
          ? cacheState.lastGoodPrimary
          : primaryResult.contests;

      const supplementalContests =
        supplementalResult.status === "error" && cacheState?.lastGoodSupplemental.length
          ? cacheState.lastGoodSupplemental
          : supplementalResult.contests;

      const confirmed: Contest[] = [...primaryContests, ...supplementalContests];
      const fetchNowMs = Date.now();
      const estimated = generateEstimatedContests(confirmed, fetchNowMs);
      const merged = mergeAndDedupeContests(
        [...confirmed, ...estimated],
        scheduleHistory,
        fetchNowMs
      );

      for (const c of merged) {
        if (c.confidence === "confirmed") {
          scheduleHistory.set(c.id, {
            startMs: c.startMs,
            rescheduled: c.rescheduled,
          });
        }
      }

      const response: ApiResponse = {
        contests: merged,
        serverTime: fetchNowMs,
        cachedAt: new Date(fetchNowMs).toISOString(),
        status: {
          primary:
            primaryResult.status === "ok" || primaryResult.status === "no-data"
              ? primaryResult.status
              : "error",
          supplemental: supplementalResult.status,
        },
      };

      const anyErrorWithoutBackup =
        (primaryResult.status === "error" && !cacheState?.lastGoodPrimary.length) ||
        (supplementalResult.status === "error" && !cacheState?.lastGoodSupplemental.length);

      cacheState = {
        data: response,
        expiresAt:
          fetchNowMs + (anyErrorWithoutBackup ? ERROR_RETRY_TTL_MS : UPSTREAM_MIN_INTERVAL_MS),
        lastGoodPrimary:
          primaryResult.status === "ok"
            ? primaryResult.contests
            : cacheState?.lastGoodPrimary ?? [],
        lastGoodSupplemental:
          supplementalResult.status === "ok"
            ? supplementalResult.contests
            : cacheState?.lastGoodSupplemental ?? [],
      };

      return response;
    } finally {
      inflightRequest = null;
    }
  })();

  return inflightRequest;
}
