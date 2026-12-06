import type { Contest } from "@/app/types";
import { LONG_CONTEST_THRESHOLD_SEC } from "@/lib/contest-config";

const PLATFORM_SLUG_PREFIX: Record<string, string> = {
  "codeforces.com": "cf",
  codeforces: "cf",
  "codechef.com": "cc",
  codechef: "cc",
  "leetcode.com": "lc",
  leetcode: "lc",
  "atcoder.jp": "ac",
  atcoder: "ac",
  "hackerrank.com": "hr",
  hackerrank: "hr",
  "hackerearth.com": "he",
  hackerearth: "he",
  "topcoder.com": "tc",
  topcoder: "tc",
  geeksforgeeks: "gfg",
  "cups.online": "co",
};

function sanitizeSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Generates a deterministic, URL-safe, CSS-ident-safe slug for a contest.
 * Always starts with a letter so `contest-${slug}` is valid as a CSS
 * `view-transition-name`.
 */
export function contestToSlug(
  contest: Pick<Contest, "id" | "platform">
): string {
  const colonIdx = contest.id.indexOf(":");
  const platformKey =
    colonIdx !== -1 ? contest.id.slice(0, colonIdx) : contest.platform;
  const externalId =
    colonIdx !== -1 ? contest.id.slice(colonIdx + 1) : contest.id;

  const prefix =
    PLATFORM_SLUG_PREFIX[platformKey.toLowerCase()] ??
    (sanitizeSegment(platformKey.replace(/\.[a-z]+$/i, "")) || "cb");
  const cleanId = sanitizeSegment(externalId) || "event";
  return `${prefix}-${cleanId}`;
}

export function findContestBySlug<T extends Pick<Contest, "id" | "platform">>(
  contests: readonly T[],
  slug: string
): T | undefined {
  const normalized = slug.trim().toLowerCase();
  const exact = contests.find((c) => contestToSlug(c) === normalized);
  if (exact) return exact;

  try {
    const decoded = decodeURIComponent(slug);
    return contests.find((c) => c.id === decoded);
  } catch {
    return undefined;
  }
}

export function isShortContest(
  contest: Pick<Contest, "kind" | "durationSec">
): boolean {
  return (
    contest.kind !== "long" &&
    contest.durationSec > 0 &&
    contest.durationSec <= LONG_CONTEST_THRESHOLD_SEC
  );
}

/**
 * Finds contests whose active time window overlaps with `target`.
 * Excludes long-running (>48h) contests by default so week-long challenges do
 * not mark every rated round as clashing.
 */
export function findClashingContests<
  T extends Pick<Contest, "id" | "startMs" | "endMs" | "kind" | "durationSec">
>(
  target: T,
  contests: readonly T[],
  options: { includeLong?: boolean } = {}
): T[] {
  const includeLong = options.includeLong ?? false;
  if (!includeLong && !isShortContest(target)) {
    return [];
  }

  return contests.filter((other) => {
    if (other.id === target.id) return false;
    if (!includeLong && !isShortContest(other)) return false;
    return target.startMs < other.endMs && other.startMs < target.endMs;
  });
}
