import type { Contest } from "@/app/types";
import { canNotifyContest } from "@/lib/prefs";
import { countdownToTabTitle } from "@/lib/utils";

const TWENTY_FOUR_HOURS_MS = 24 * 3600 * 1000;
const FINAL_MINUTE_MS = 60 * 1000;
const MINUTE_UPDATE_INTERVAL_MS = 60 * 1000;

const STATIC_ROUTE_TITLES: Record<string, string> = {
  "/": "ContestBell",
  "/contests": "All Contests · ContestBell",
  "/calendar": "Calendar · ContestBell",
  "/reminders": "My Reminders · ContestBell",
  "/favorites": "Favorites · ContestBell",
  "/history": "History · ContestBell",
  "/focus": "Focus Mode · ContestBell",
  "/profile": "Profile · ContestBell",
  "/settings": "Settings · ContestBell",
  "/about": "About · ContestBell",
  "/privacy": "Privacy · ContestBell",
  "/terms": "Terms · ContestBell",
};

export function getStaticRouteTitle(
  pathname: string,
  contestName?: string | null
): string {
  if (pathname.startsWith("/contests/")) {
    return contestName ? `${contestName} · ContestBell` : "Contest Details · ContestBell";
  }
  return STATIC_ROUTE_TITLES[pathname] ?? "ContestBell";
}

export interface TabCountdownTarget {
  contest: Contest;
  diffMs: number;
}

export interface FindTabCountdownTargetInput {
  contests: Contest[];
  nowMs: number;
  isSignedIn: boolean;
  showCountdownInTitle: boolean;
  scheduledIds: Set<string>;
  mutedIds: Set<string>;
}

/**
 * Selects the next upcoming confirmed contest with a reminder set within 24h,
 * ONLY when the user is signed in and the tab countdown setting is enabled.
 */
export function findTabCountdownTarget(
  input: FindTabCountdownTargetInput
): TabCountdownTarget | null {
  const {
    contests,
    nowMs,
    isSignedIn,
    showCountdownInTitle,
    scheduledIds,
    mutedIds,
  } = input;

  if (!isSignedIn || !showCountdownInTitle) return null;

  const eligible = contests
    .filter((c) => {
      if (!canNotifyContest(c)) return false;
      if (mutedIds.has(c.id)) return false;
      if (!scheduledIds.has(c.id)) return false;
      const diffMs = c.startMs - nowMs;
      return diffMs > 0 && diffMs <= TWENTY_FOUR_HOURS_MS;
    })
    .sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));

  if (eligible.length === 0) return null;
  const contest = eligible[0];
  return { contest, diffMs: contest.startMs - nowMs };
}

export function formatLiveTabTitle(contestName: string, diffMs: number): string {
  const cd = countdownToTabTitle(diffMs);
  return cd ? `(${cd}) ${contestName}` : contestName;
}

export interface TabTitleSchedulerState {
  mode: "static" | "minute" | "second";
  targetContestId: string | null;
  lastUpdatedAtNowMs: number | null;
  lastSecondBucket: number | null;
  title: string;
}

export const INITIAL_TAB_TITLE_STATE: TabTitleSchedulerState = {
  mode: "static",
  targetContestId: null,
  lastUpdatedAtNowMs: null,
  lastSecondBucket: null,
  title: "ContestBell",
};

/**
 * Pure scheduler that keeps the tab title static unless an eligible countdown
 * is active, updating once per minute above 60s and every second in the final 60s.
 */
export function computeNextTabTitle(
  prev: TabTitleSchedulerState,
  params: {
    staticTitle: string;
    target: TabCountdownTarget | null;
    nowMs: number;
  }
): { title: string; nextState: TabTitleSchedulerState; shouldRedDotFavicon: boolean } {
  const { staticTitle, target, nowMs } = params;

  if (!target) {
    return {
      title: staticTitle,
      nextState: {
        mode: "static",
        targetContestId: null,
        lastUpdatedAtNowMs: null,
        lastSecondBucket: null,
        title: staticTitle,
      },
      shouldRedDotFavicon: false,
    };
  }

  const { contest, diffMs } = target;
  const secondBucket = Math.floor(diffMs / 1000);
  const shouldRedDotFavicon = diffMs < 15 * 60 * 1000;

  // Final 60 seconds: update on every second transition
  if (diffMs <= FINAL_MINUTE_MS) {
    if (
      prev.mode === "second" &&
      prev.targetContestId === contest.id &&
      prev.lastSecondBucket === secondBucket
    ) {
      return { title: prev.title, nextState: prev, shouldRedDotFavicon };
    }
    const nextTitle = formatLiveTabTitle(contest.name, diffMs);
    return {
      title: nextTitle,
      nextState: {
        mode: "second",
        targetContestId: contest.id,
        lastUpdatedAtNowMs: nowMs,
        lastSecondBucket: secondBucket,
        title: nextTitle,
      },
      shouldRedDotFavicon,
    };
  }

  // > 60 seconds: update immediately when entering minute mode or switching contest,
  // then only once per minute (60_000ms) thereafter.
  const sameMinuteSession =
    prev.mode === "minute" &&
    prev.targetContestId === contest.id &&
    prev.lastUpdatedAtNowMs !== null;

  if (
    sameMinuteSession &&
    Math.abs(nowMs - prev.lastUpdatedAtNowMs!) < MINUTE_UPDATE_INTERVAL_MS
  ) {
    return { title: prev.title, nextState: prev, shouldRedDotFavicon };
  }

  const nextTitle = formatLiveTabTitle(contest.name, diffMs);
  return {
    title: nextTitle,
    nextState: {
      mode: "minute",
      targetContestId: contest.id,
      lastUpdatedAtNowMs: nowMs,
      lastSecondBucket: secondBucket,
      title: nextTitle,
    },
    shouldRedDotFavicon,
  };
}
