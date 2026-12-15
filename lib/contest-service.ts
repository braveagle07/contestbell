import { ApiResponse, Contest, SourceHealthSnapshot, SourceHealthStatus } from "@/app/types";
import {
  generateEstimatedContests,
  mergeAndDedupeContests,
  normalizeAggregatorContest,
  normalizeCodeforcesContest,
  RawAggregatorContest,
  RawCodeforcesContest,
  ScheduleSnapshotEntry,
} from "@/lib/contests";
import { fetchJsonWithRetry, type FetchJsonResult } from "@/lib/fetch-resilience";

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
  lastPrimarySuccessAt: number | null;
  lastSupplementalSuccessAt: number | null;
  primaryHealth: SourceHealthSnapshot;
  supplementalHealth: SourceHealthSnapshot;
}

let cacheState: CachedState | null = null;
let lastAggregatorAttemptAt = 0;
let inflightRequest: Promise<ApiResponse> | null = null;
const scheduleHistory = new Map<string, ScheduleSnapshotEntry>();

async function fetchCodeforces(): Promise<{
  contests: Contest[];
  status: "ok" | "error" | "no-data";
}> {
  const res = await fetchJsonWithRetry<{
    status?: string;
    result?: RawCodeforcesContest[];
  }>("https://codeforces.com/api/contest.list", {
    timeoutMs: 10_000,
    backoffMs: 400,
  });

  if (!res.ok || res.data?.status !== "OK" || !Array.isArray(res.data.result)) {
    return { contests: [], status: "error" };
  }

  const nowMs = Date.now();
  const active = res.data.result.filter(
    (c) => c.phase === "BEFORE" || c.phase === "CODING"
  );
  const contests = active.map((c) => normalizeCodeforcesContest(c, nowMs));

  return { contests, status: contests.length > 0 ? "ok" : "no-data" };
}

async function fetchAggregator(): Promise<{
  contests: Contest[];
  status: "ok" | "error" | "unavailable";
  usedCachedWithinInterval?: boolean;
}> {
  const username = process.env.CLIST_USERNAME?.trim();
  const apiKey = process.env.CLIST_API_KEY?.trim();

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
    return {
      contests: cacheState.lastGoodSupplemental,
      status: "ok",
      usedCachedWithinInterval: true,
    };
  }
  lastAggregatorAttemptAt = nowMs;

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

  interface AggregatorPageResponse {
    meta?: { next?: string | null };
    objects?: RawAggregatorContest[];
  }

  let nextUrl: string | null = `https://clist.by/api/v4/contest/?${params}`;
  let pages = 0;

  while (nextUrl && pages < 3) {
    pages++;
    const res: FetchJsonResult<AggregatorPageResponse> =
      await fetchJsonWithRetry<AggregatorPageResponse>(nextUrl, {
        headers,
        timeoutMs: 15_000,
        backoffMs: 500,
      });

    if (!res.ok || !res.data) {
      return { contests: [], status: "error" };
    }

    const objects = Array.isArray(res.data.objects) ? res.data.objects : [];
    collected.push(...objects);

    // Supplemental source sets meta.next even when fewer than `limit` rows return; stop if page wasn't full.
    if (objects.length < 200 || !res.data.meta?.next) {
      nextUrl = null;
    } else {
      nextUrl = res.data.meta.next.startsWith("http")
        ? res.data.meta.next
        : `https://clist.by${res.data.meta.next}`;
    }
  }

  const contests: Contest[] = [];
  const parseNow = Date.now();
  for (const raw of collected) {
    const normalized = normalizeAggregatorContest(raw, parseNow);
    if (normalized) contests.push(normalized);
  }

  return { contests, status: "ok" };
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

      const fetchNowMs = Date.now();
      const prevPrimaryBackup = cacheState?.lastGoodPrimary ?? [];
      const prevSupplementalBackup = cacheState?.lastGoodSupplemental ?? [];

      const primaryServedSaved =
        primaryResult.status === "error" && prevPrimaryBackup.length > 0;
      const supplementalServedSaved =
        (supplementalResult.status === "error" || supplementalResult.status === "unavailable") &&
        prevSupplementalBackup.length > 0;

      const primaryContests = primaryServedSaved ? prevPrimaryBackup : primaryResult.contests;
      const supplementalContests = supplementalServedSaved
        ? prevSupplementalBackup
        : supplementalResult.contests;

      const lastPrimarySuccessAt =
        primaryResult.status === "ok" || primaryResult.status === "no-data"
          ? fetchNowMs
          : cacheState?.lastPrimarySuccessAt ?? null;

      const lastSupplementalSuccessAt =
        supplementalResult.status === "ok" && !supplementalResult.usedCachedWithinInterval
          ? fetchNowMs
          : cacheState?.lastSupplementalSuccessAt ??
            (supplementalResult.status === "ok" ? fetchNowMs : null);

      const primaryHealth: SourceHealthSnapshot = {
        status:
          primaryResult.status === "ok" || primaryResult.status === "no-data"
            ? "ok"
            : primaryServedSaved
              ? "stale"
              : "failing",
        lastSuccessAt: lastPrimarySuccessAt ? new Date(lastPrimarySuccessAt).toISOString() : null,
        contestCount: primaryContests.length,
      };

      const supplementalHealth: SourceHealthSnapshot = {
        status:
          supplementalResult.status === "ok"
            ? "ok"
            : supplementalServedSaved
              ? "stale"
              : "failing",
        lastSuccessAt: lastSupplementalSuccessAt
          ? new Date(lastSupplementalSuccessAt).toISOString()
          : null,
        contestCount: supplementalContests.length,
      };

      const confirmed: Contest[] = [...primaryContests, ...supplementalContests];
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
          supplemental:
            supplementalResult.status === "ok"
              ? "ok"
              : supplementalResult.status === "unavailable"
                ? "unavailable"
                : "error",
        },
        sourceHealth: {
          primary: primaryHealth,
          supplemental: supplementalHealth,
        },
      };

      const anyErrorWithoutBackup =
        (primaryResult.status === "error" && !prevPrimaryBackup.length) ||
        (supplementalResult.status === "error" && !prevSupplementalBackup.length);

      cacheState = {
        data: response,
        expiresAt:
          fetchNowMs + (anyErrorWithoutBackup ? ERROR_RETRY_TTL_MS : UPSTREAM_MIN_INTERVAL_MS),
        lastGoodPrimary:
          primaryResult.status === "ok" ? primaryResult.contests : prevPrimaryBackup,
        lastGoodSupplemental:
          supplementalResult.status === "ok"
            ? supplementalResult.contests
            : prevSupplementalBackup,
        lastPrimarySuccessAt,
        lastSupplementalSuccessAt,
        primaryHealth,
        supplementalHealth,
      };

      return response;
    } finally {
      inflightRequest = null;
    }
  })();

  return inflightRequest;
}

export interface HealthEndpointPayload {
  status: SourceHealthStatus | "degraded";
  sources: {
    primary: SourceHealthSnapshot;
    supplemental: SourceHealthSnapshot;
  };
  totalContests: number;
  checkedAt: string;
}

export async function getContestSourceHealth(
  warmIfEmpty = true
): Promise<HealthEndpointPayload> {
  if (warmIfEmpty && !cacheState) {
    await getContestsSnapshot();
  }

  const primary = cacheState?.primaryHealth ?? {
    status: "failing" as const,
    lastSuccessAt: null,
    contestCount: 0,
  };
  const supplemental = cacheState?.supplementalHealth ?? {
    status: "failing" as const,
    lastSuccessAt: null,
    contestCount: 0,
  };

  let overall: HealthEndpointPayload["status"] = "ok";
  if (primary.status === "failing" && supplemental.status === "failing") {
    overall = "failing";
  } else if (primary.status !== "ok" || supplemental.status !== "ok") {
    overall = "degraded";
  }

  return {
    status: overall,
    sources: {
      primary,
      supplemental,
    },
    totalContests: cacheState?.data.contests.length ?? 0,
    checkedAt: new Date().toISOString(),
  };
}
