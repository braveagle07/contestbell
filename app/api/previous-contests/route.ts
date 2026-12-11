import { NextResponse } from "next/server";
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
  try {
    const res = await fetch("https://codeforces.com/api/contest.list?gym=false", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { items: cfCache?.items ?? [], ok: false };
    const json = (await res.json()) as {
      status?: string;
      result?: RawFinishedCodeforcesContest[];
    };
    if (json.status !== "OK" || !Array.isArray(json.result)) {
      return { items: cfCache?.items ?? [], ok: false };
    }
    const finished = json.result.filter((c) => c.phase === "FINISHED");
    cfCache = { items: finished, expiresAt: now + CF_CACHE_TTL_MS };
    return { items: finished, ok: true };
  } catch {
    return { items: cfCache?.items ?? [], ok: false };
  }
}

async function getPastAggregatorForPlatform(platform: string): Promise<RawPastAggregatorContest[]> {
  const resource = RESOURCE_BY_PLATFORM[platform];
  const username = process.env.CLIST_USERNAME;
  const apiKey = process.env.CLIST_API_KEY;
  if (!resource || !username || !apiKey) return [];

  const now = Date.now();
  const cached = pastCache.get(platform);
  if (cached && cached.expiresAt > now) {
    return cached.items;
  }

  try {
    const params = new URLSearchParams({
      resource,
      upcoming: "false",
      end__lt: new Date(now).toISOString(),
      order_by: "-start",
      limit: "25",
      format: "json",
    });
    const res = await fetch(`https://clist.by/api/v4/contest/?${params}`, {
      headers: { Authorization: `ApiKey ${username}:${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return cached?.items ?? [];
    const json = (await res.json()) as { objects?: RawPastAggregatorContest[] };
    const objects = Array.isArray(json.objects) ? json.objects : [];
    pastCache.set(platform, { items: objects, expiresAt: now + PAST_AGG_CACHE_TTL_MS });
    return objects;
  } catch {
    return cached?.items ?? [];
  }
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
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" },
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
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" },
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
