"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { findContestBySlug } from "@/lib/contest-slug";
import { useAuth } from "@/lib/supabase/auth-context";
import {
  INITIAL_TAB_TITLE_STATE,
  type TabTitleSchedulerState,
  computeNextTabTitle,
  findTabCountdownTarget,
  getStaticRouteTitle,
} from "@/lib/tab-title";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { restoreFavicon, setRedDotFavicon } from "@/lib/utils";

/**
 * Keeps document.title accurate per route and shows a live countdown ONLY
 * when signed in, opted in, and within 24h of a reminded confirmed contest.
 */
export default function TabTitleController() {
  const pathname = usePathname() || "/";
  const auth = useAuth();
  const { activeContests, nowMs, mounted } = useContestData();
  const { notifScheduled, mutedSet, showCountdownInTitle } = useClientPrefs();

  const stateRef = useRef<TabTitleSchedulerState>(INITIAL_TAB_TITLE_STATE);

  useEffect(() => {
    if (!mounted) return;

    let contestName: string | null = null;
    if (pathname.startsWith("/contests/")) {
      const slug = decodeURIComponent(pathname.slice("/contests/".length).split("/")[0] ?? "");
      const match = findContestBySlug(activeContests, slug);
      contestName = match?.name ?? null;

      // Wait for SWR contests before clobbering a valid SSR "<Contest name> · ContestBell" title
      if (!contestName && activeContests.length === 0 && document.title.endsWith(" · ContestBell")) {
        contestName = document.title.slice(0, -" · ContestBell".length);
      }
    }

    const staticTitle = getStaticRouteTitle(pathname, contestName);

    const target =
      nowMs !== null
        ? findTabCountdownTarget({
            contests: activeContests,
            nowMs,
            isSignedIn: Boolean(auth.user),
            showCountdownInTitle,
            scheduledIds: notifScheduled,
            mutedIds: mutedSet,
          })
        : null;

    const { title, nextState, shouldRedDotFavicon } = computeNextTabTitle(stateRef.current, {
      staticTitle,
      target,
      nowMs: nowMs ?? 0,
    });

    stateRef.current = nextState;

    if (document.title !== title) {
      document.title = title;
    }

    if (shouldRedDotFavicon) {
      setRedDotFavicon();
    } else {
      restoreFavicon();
    }
  }, [
    mounted,
    pathname,
    auth.user,
    activeContests,
    nowMs,
    notifScheduled,
    mutedSet,
    showCountdownInTitle,
  ]);

  useEffect(() => {
    return () => {
      restoreFavicon();
    };
  }, []);

  return null;
}
