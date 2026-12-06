"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import useSWR from "swr";
import type { ApiResponse, Contest } from "@/app/types";
import { calibrateServerClock, useNow } from "@/lib/now";
import {
  PREFS_CHANGE_EVENT,
  PaletteId,
  ThemeId,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";
import { ALL_PLATFORMS, BRAND_LOGOS } from "@/lib/platforms";
import { detectTimezone, normalizeTimezone } from "@/lib/utils";

const STORAGE_SOUND = "cb-sound";
const UI_PREFS_EVENT = "cb-ui-prefs-change";

export function notifyUiPrefs(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(UI_PREFS_EVENT));
  }
}

export function subscribeClientPrefs(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PREFS_CHANGE_EVENT, listener);
  window.addEventListener(UI_PREFS_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, listener);
    window.removeEventListener(UI_PREFS_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

async function contestsFetcher(url: string): Promise<ApiResponse> {
  const requestStartLocalMs = Date.now();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as ApiResponse;
  calibrateServerClock({
    serverTimeMs: json.serverTime,
    dateHeader: res.headers.get("Date"),
    requestStartLocalMs,
    responseEndLocalMs: Date.now(),
  });
  return json;
}

export function applyThemeWithTransition(theme: ThemeId, x?: number, y?: number): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (
    document.startViewTransition &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  ) {
    if (x !== undefined && y !== undefined) {
      root.style.setProperty("--vt-x", `${x}px`);
      root.style.setProperty("--vt-y", `${y}px`);
    }
    document.startViewTransition(() => {
      localPrefs.setTheme(theme);
    });
  } else {
    localPrefs.setTheme(theme);
  }
  notifyUiPrefs();
}

export function useContestData() {
  const nowMs = useNow();
  const mounted = nowMs !== null;

  const { data, error, isLoading, isValidating, mutate } = useSWR<ApiResponse>(
    "/api/contests",
    contestsFetcher,
    {
      refreshInterval: 60_000,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 2_000,
      focusThrottleInterval: 2_000,
    }
  );

  const activeContests = useMemo(() => {
    const raw = data?.contests ?? [];
    if (nowMs === null) return raw;
    return raw.filter((c) => c.endMs > nowMs);
  }, [data, nowMs]);

  const availablePlatforms = useMemo(() => {
    const present = new Set(activeContests.map((c) => c.platform));
    return [
      ...ALL_PLATFORMS.filter((p) => present.has(p)),
      ...Array.from(present).filter(
        (p) => !(ALL_PLATFORMS as readonly string[]).includes(p)
      ),
    ];
  }, [activeContests]);

  return {
    data,
    error,
    isLoading,
    isValidating,
    mutate,
    nowMs,
    mounted,
    activeContests,
    availablePlatforms,
  };
}

export function useClientPrefs() {
  const timezone = useSyncExternalStore(
    subscribeClientPrefs,
    () => {
      const stored = localPrefs.getTimezone();
      return stored ? normalizeTimezone(stored) : detectTimezone();
    },
    () => "Asia/Kolkata"
  );
  const setTimezone = useCallback((tz: string) => {
    localPrefs.setTimezone(normalizeTimezone(tz));
  }, []);

  const theme = useSyncExternalStore<ThemeId>(
    subscribeClientPrefs,
    () => localPrefs.getTheme(),
    () => "dark"
  );

  const palette = useSyncExternalStore<PaletteId>(
    subscribeClientPrefs,
    () => localPrefs.getPalette(),
    () => "violet"
  );
  const setPalette = useCallback((p: PaletteId) => {
    localPrefs.setPalette(p);
    notifyUiPrefs();
  }, []);

  const platformsJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getSelectedPlatforms()),
    () => "[]"
  );
  const selectedPlatforms = useMemo(
    () => JSON.parse(platformsJson) as string[],
    [platformsJson]
  );
  const setSelectedPlatforms = useCallback((platforms: string[]) => {
    localPrefs.setSelectedPlatforms(platforms);
  }, []);

  const remindersJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getReminders()),
    () => "[]"
  );
  const notifScheduled = useMemo(
    () => new Set(JSON.parse(remindersJson) as string[]),
    [remindersJson]
  );

  const favoritesJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getFavorites()),
    () => "[]"
  );
  const favoritesSet = useMemo(
    () => new Set(JSON.parse(favoritesJson) as string[]),
    [favoritesJson]
  );

  const mutedJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getMutedContests()),
    () => "[]"
  );
  const mutedSet = useMemo(
    () => new Set(JSON.parse(mutedJson) as string[]),
    [mutedJson]
  );

  const soundRaw = useSyncExternalStore(
    subscribeClientPrefs,
    () => {
      try {
        return localStorage.getItem(STORAGE_SOUND) === "true" ? "true" : "false";
      } catch {
        return "false";
      }
    },
    () => "false"
  );
  const soundOn = soundRaw === "true";
  const toggleSound = useCallback(() => {
    try {
      const curr = localStorage.getItem(STORAGE_SOUND) === "true";
      localStorage.setItem(STORAGE_SOUND, String(!curr));
      notifyUiPrefs();
    } catch {}
  }, []);

  const toggleFavorite = useCallback((c: Contest) => {
    localPrefs.toggleFavorite(c.id);
    notifyUiPrefs();
  }, []);

  const toggleMute = useCallback((c: Contest) => {
    localPrefs.toggleMutedContest(c.id);
    notifyUiPrefs();
  }, []);

  const scheduleNotification = useCallback(
    async (
      contest: Contest,
      onStatus?: (msg: string) => void,
      onBellStrike?: () => void
    ) => {
      if (!canNotifyContest(contest)) {
        onStatus?.("Estimated contests never trigger notifications until confirmed.");
        return;
      }
      if (localPrefs.hasReminder(contest.id)) {
        localPrefs.removeReminder(contest.id);
        notifyUiPrefs();
        return;
      }
      if (typeof window === "undefined" || !("Notification" in window)) {
        onStatus?.("Browser notifications aren't supported. Use Calendar or .ics.");
        return;
      }
      let perm = Notification.permission;
      if (perm === "default") perm = await Notification.requestPermission();
      if (perm !== "granted") {
        onStatus?.("Notifications blocked — use Calendar or .ics reminders.");
        return;
      }

      const start = contest.startMs ?? Date.parse(contest.startTime);
      const now = Date.now();
      let scheduled = false;

      const schedule = (delay: number, title: string, body: string) => {
        if (delay > 0) {
          setTimeout(() => {
            new Notification(title, {
              body,
              icon: BRAND_LOGOS.icon192,
              tag: `${contest.id}-${delay}`,
            });
          }, delay);
          scheduled = true;
        }
      };

      schedule(
        start - 24 * 3600 * 1000 - now,
        `Tomorrow: ${contest.name}`,
        `${contest.platform} contest is tomorrow.`
      );
      schedule(
        start - 15 * 60 * 1000 - now,
        `Starting soon: ${contest.name}`,
        `${contest.platform} contest starts in 15 minutes!`
      );

      if (scheduled) {
        localPrefs.addReminder(contest.id);
        onBellStrike?.();
        notifyUiPrefs();
      } else {
        onStatus?.("Contest starts in under 15 minutes — check it live!");
      }
    },
    []
  );

  return {
    timezone,
    setTimezone,
    theme,
    palette,
    setPalette,
    selectedPlatforms,
    setSelectedPlatforms,
    notifScheduled,
    favoritesSet,
    mutedSet,
    soundOn,
    toggleSound,
    toggleFavorite,
    toggleMute,
    scheduleNotification,
  };
}
