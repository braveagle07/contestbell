import { NextResponse } from "next/server";
import { fetchJsonWithRetry } from "@/lib/fetch-resilience";
import {
  type PreviousContestsResult,
  type RawFinishedCodeforcesContest,
  type RawPastAggregatorContest,
  buildDeterministicPreviousThree,
  selectCodeforcesPreviousThree,
} from "@/lib/previous-contests";

const CF_CACHE_TTL_MS = 10 * 60 * 1000;
const PAST_AGG_CACHE_TTL_MS = 15 * 60 * 1000;

const RESOURCE_BY_PLATFORM: Record<string, string> = {
  CodeChef: "codechef.com",
  LeetCode: "leetcode.com",
  AtCoder: "atcoder.jp",
};

let cfCache: { items: RawFinishedCodeforcesContest[]; expiresAt: number } | null = null;
const pastCache = new Map<string, { items: RawPastAggregatorContest[]; expiresAt: number }>();

async function getFinishedCodeforces(): Promise<{
  items: RawFinishedCodeforcesContest[];
  ok: boolean;
}> {
  const now = Date.now();
  if (cfCache && cfCache.expiresAt > now) {
    return { items: cfCache.items, ok: true };
  }
  const res = await fetchJsonWithRetry<{
    status?: string;
    result?: RawFinishedCodeforcesContest[];
  }>("https://codeforces.com/api/contest.list?gym=false", {
    timeoutMs: 10_000,
    backoffMs: 400,
  });
  if (!res.ok || res.data?.status !== "OK" || !Array.isArray(res.data.result)) {
    return { items: cfCache?.items ?? [], ok: false };
  }
  const finished = res.data.result.filter((c) => c.phase === "FINISHED");
  cfCache = { items: finished, expiresAt: now + CF_CACHE_TTL_MS };
  return { items: finished, ok: true };
}

async function getPastAggregatorForPlatform(platform: string): Promise<RawPastAggregatorContest[]> {
  const resource = RESOURCE_BY_PLATFORM[platform];
  const username = process.env.CLIST_USERNAME?.trim();
  const apiKey = process.env.CLIST_API_KEY?.trim();
  if (!resource || !username || !apiKey) return [];

  const now = Date.now();
  const cached = pastCache.get(platform);
  if (cached && cached.expiresAt > now) {
    return cached.items;
  }

  const params = new URLSearchParams({
    resource,
    upcoming: "false",
    end__lt: new Date(now).toISOString(),
    order_by: "-start",
    limit: "25",
    format: "json",
  });
  const res = await fetchJsonWithRetry<{ objects?: RawPastAggregatorContest[] }>(
    `https://clist.by/api/v4/contest/?${params}`,
    {
      headers: { Authorization: `ApiKey ${username}:${apiKey}` },
      timeoutMs: 8_000,
      backoffMs: 400,
    }
  );
  if (!res.ok || !res.data) return cached?.items ?? [];
  const objects = Array.isArray(res.data.objects) ? res.data.objects : [];
  pastCache.set(platform, { items: objects, expiresAt: now + PAST_AGG_CACHE_TTL_MS });
  return objects;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const platform = searchParams.get("platform")?.trim() ?? "";
  const name = searchParams.get("name")?.trim() ?? "";
  const contestId = searchParams.get("contestId")?.trim() ?? undefined;
  const startMsParam = Number(searchParams.get("startMs") ?? 0);
  const nowMs = Date.now();

  if (!platform || !name) {
    return NextResponse.json(
      { error: "Missing platform or contest name parameter." },
      { status: 400 }
    );
  }

  if (platform === "Codeforces") {
    const cf = await getFinishedCodeforces();
    if (!cf.ok && cf.items.length === 0) {
      return NextResponse.json(
        {
          supported: false,
          seriesLabel: null,
          items: [],
          message: "Could not load finished Codeforces rounds right now.",
        } satisfies PreviousContestsResult,
        { status: 200 }
      );
    }

    const items = selectCodeforcesPreviousThree(cf.items, name, nowMs, contestId);
    const result: PreviousContestsResult = {
      supported: items.length > 0,
      seriesLabel: items[0]?.series ?? "Rated",
      items,
      message:
        items.length === 0
          ? "No completed Codeforces rounds found for this series."
          : undefined,
    };
    return NextResponse.json(result, {
      headers: { "Cache-Control": "public, max-age=120, s-maxage=600, stale-while-revalidate=1200" },
    });
  }

  if (platform === "CodeChef" || platform === "LeetCode" || platform === "AtCoder") {
    const pastReal = await getPastAggregatorForPlatform(platform);
    const result = buildDeterministicPreviousThree(
      platform,
      name,
      Number.isFinite(startMsParam) ? startMsParam : nowMs,
      nowMs,
      pastReal
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "public, max-age=120, s-maxage=600, stale-while-revalidate=1200" },
    });
  }

  return NextResponse.json(
    {
      supported: false,
      seriesLabel: null,
      items: [],
      message: `Previous contests not available for ${platform}.`,
    } satisfies PreviousContestsResult,
    {
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" },
    }
  );
}
