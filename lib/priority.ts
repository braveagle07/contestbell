import { Contest } from "@/app/types";
import {
  classifyContest,
  ContestImportance,
  getPlatformWeight,
  LONG_CONTEST_THRESHOLD_SEC,
} from "@/lib/contest-config";
import { localPrefs } from "@/lib/prefs";

export interface HeroRankingOptions {
  nowMs?: number;
  selectedPlatforms?: string[];
  remindedIds?: Iterable<string>;
}

export interface HeroRankingResult {
  primary: Contest | null;
  secondary: Contest[];
  reason: string | null;
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

interface RankedCandidate {
  contest: Contest;
  tier: number;
  reason: string;
  weight: number;
  importanceRank: number;
}

function getImportanceRank(importance: ContestImportance): number {
  if (importance === "major") return 2;
  if (importance === "normal") return 1;
  return 0;
}

function isLongContest(contest: Contest): boolean {
  return contest.kind === "long" || contest.durationSec > LONG_CONTEST_THRESHOLD_SEC;
}

function buildTierAndReason(
  contest: Contest,
  nowMs: number,
  selectedSet: Set<string>,
  remindedSet: Set<string>
): { tier: number; reason: string; importance: ContestImportance } {
  const { importance, label } = classifyContest(
    contest.platform,
    contest.name,
    contest.durationSec
  );

  const isLive = contest.startMs <= nowMs && nowMs < contest.endMs;
  const msUntilStart = contest.startMs - nowMs;
  const isReminded = remindedSet.has(contest.id);

  // Non-hero series (Kotlin Heroes, ICPC challenges, gym) stay out of hero tiers
  // unless the user explicitly asked to be reminded about them.
  if (importance === "minor" && !isReminded) {
    return {
      tier: 6,
      reason: isLive ? "Live now" : "Upcoming",
      importance,
    };
  }

  // Tier 0: live now and rated
  if (isLive && contest.kind === "rated") {
    return { tier: 0, reason: "Live now", importance };
  }

  // Tier 1: starts within 60 minutes
  if (!isLive && msUntilStart > 0 && msUntilStart <= ONE_HOUR_MS) {
    const mins = Math.max(1, Math.ceil(msUntilStart / 60000));
    return { tier: 1, reason: `Starts in ${mins} min`, importance };
  }

  // Tier 2: user pressed "Remind me"
  if (isReminded) {
    return { tier: 2, reason: "You set a reminder", importance };
  }

  // Tier 3: rated contest starting within 24h
  if (!isLive && contest.kind === "rated" && msUntilStart > 0 && msUntilStart <= TWENTY_FOUR_HOURS_MS) {
    return {
      tier: 3,
      reason: label ? `Rated · ${label}` : "Rated · Within 24h",
      importance,
    };
  }

  // Tier 4: soonest upcoming on the user's selected platforms
  if (!isLive && selectedSet.size > 0 && selectedSet.has(contest.platform)) {
    return {
      tier: 4,
      reason: `Selected · ${contest.platform}`,
      importance,
    };
  }

  // Tier 5: everything else
  if (isLive) {
    return { tier: 5, reason: "Live now", importance };
  }
  return {
    tier: 5,
    reason: contest.kind === "rated" && label ? `Rated · ${label}` : "Next upcoming",
    importance,
  };
}

/**
 * Pure hero priority ranking function.
 * Excludes ended contests and long-running contests (`kind === "long"` or `durationSec > 48h`).
 */
export function rankHeroContests(
  contests: Contest[],
  options: HeroRankingOptions = {}
): HeroRankingResult {
  const nowMs = options.nowMs ?? Date.now();
  const selectedSet = new Set(options.selectedPlatforms ?? []);
  const remindedSet = new Set(
    options.remindedIds !== undefined
      ? options.remindedIds
      : typeof window !== "undefined"
        ? localPrefs.getReminders()
        : []
  );

  const candidates: RankedCandidate[] = [];

  for (const contest of contests) {
    if (contest.endMs <= nowMs) continue;
    if (isLongContest(contest)) continue;

    const { tier, reason, importance } = buildTierAndReason(
      contest,
      nowMs,
      selectedSet,
      remindedSet
    );

    candidates.push({
      contest,
      tier,
      reason,
      weight: getPlatformWeight(contest.platform),
      importanceRank: getImportanceRank(importance),
    });
  }

  candidates.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.weight !== b.weight) return b.weight - a.weight;
    if (a.contest.startMs !== b.contest.startMs) return a.contest.startMs - b.contest.startMs;
    if (a.importanceRank !== b.importanceRank) return b.importanceRank - a.importanceRank;
    return a.contest.id.localeCompare(b.contest.id);
  });

  // Prefer hero-worthy candidates (tier < 6) if any exist so minor/gym/practice
  // contests don't pollute primary or secondary slots when real contests exist.
  const heroWorthy = candidates.filter((c) => c.tier < 6);
  const pool = heroWorthy.length > 0 ? heroWorthy : candidates;

  const primaryEntry = pool[0] ?? null;

  return {
    primary: primaryEntry?.contest ?? null,
    secondary: pool.slice(1, 3).map((entry) => entry.contest),
    reason: primaryEntry?.reason ?? null,
  };
}
