"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import useSWR from "swr";
import type { ApiResponse, Contest } from "@/app/types";
import { unlockBellAudio } from "@/lib/bell-audio";
import { FIRST_REMINDER_PROMPT_EVENT } from "@/lib/notifications";
import { calibrateServerClock, resyncNow, useNow } from "@/lib/now";
import {
  DEFAULT_PALETTE,
  DEFAULT_REMINDER_OFFSETS,
  PREFS_CHANGE_EVENT,
  type PaletteId,
  type PrevContestStatusItem,
  type ReminderLeadOffset,
  type ThemeId,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";
import { ALL_PLATFORMS } from "@/lib/platforms";
import { useAuth } from "@/lib/supabase/auth-context";
import { detectTimezone, normalizeTimezone } from "@/lib/utils";

const STORAGE_SOUND = "cb-sound";
const UI_PREFS_EVENT = "cb-ui-prefs-change";

export interface UnifiedNotificationLogItem {
  id: string;
  contestId: string;
  contestName: string;
  platform: string;
  offsetKey: ReminderLeadOffset;
  channel: "browser_notification" | "web_push" | "in_app";
  status: "sent" | "failed" | "skipped";
  deliveredAtMs: number;
  errorMessage?: string | null;
}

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

  // Immediately resync clocks & revalidate contest data when returning from mobile background/bfcache/offline
  const lastResumeRevalidateRef = useRef<number>(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    lastResumeRevalidateRef.current = Date.now();
    const onResume = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      resyncNow();
      const now = Date.now();
      if (now - lastResumeRevalidateRef.current > 800) {
        lastResumeRevalidateRef.current = now;
        void mutate();
      }
    };
    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("pageshow", onResume);
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    return () => {
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("pageshow", onResume);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
    };
  }, [mutate]);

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
  const auth = useAuth();
  const isSignedIn = Boolean(auth.user);

  const localTimezone = useSyncExternalStore(
    subscribeClientPrefs,
    () => {
      const stored = localPrefs.getTimezone();
      return stored ? normalizeTimezone(stored) : detectTimezone();
    },
    () => "Asia/Kolkata"
  );
  const timezone =
    isSignedIn && auth.profile?.timezone
      ? normalizeTimezone(auth.profile.timezone)
      : localTimezone;

  const setTimezone = useCallback(
    (tz: string) => {
      const norm = normalizeTimezone(tz);
      localPrefs.setTimezone(norm);
      if (auth.user) {
        void auth.updateCloudProfile({ timezone: norm });
      }
    },
    [auth]
  );

  const theme = useSyncExternalStore<ThemeId>(
    subscribeClientPrefs,
    () => localPrefs.getTheme(),
    () => "dark"
  );

  const palette = useSyncExternalStore<PaletteId>(
    subscribeClientPrefs,
    () => localPrefs.getPalette(),
    () => DEFAULT_PALETTE
  );
  const setPalette = useCallback(
    (p: PaletteId) => {
      localPrefs.setPalette(p);
      if (auth.user) {
        void auth.updateCloudProfile({ palette: p });
      }
      notifyUiPrefs();
    },
    [auth]
  );

  const platformsJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getSelectedPlatforms()),
    () => "[]"
  );
  const selectedPlatforms = useMemo(() => {
    if (isSignedIn) return auth.cloudFavoritePlatforms;
    return JSON.parse(platformsJson) as string[];
  }, [isSignedIn, auth.cloudFavoritePlatforms, platformsJson]);

  const setSelectedPlatforms = useCallback(
    (platforms: string[]) => {
      if (auth.user) {
        void auth.setCloudFavoritePlatforms(platforms);
      } else {
        localPrefs.setSelectedPlatforms(platforms);
      }
    },
    [auth]
  );

  const notifScheduled = useMemo(() => {
    if (!isSignedIn) return new Set<string>();
    return new Set(auth.cloudReminders.filter((r) => !r.muted).map((r) => r.contestId));
  }, [isSignedIn, auth.cloudReminders]);

  const defaultOffsetsJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getDefaultReminderOffsets()),
    () => JSON.stringify(DEFAULT_REMINDER_OFFSETS)
  );
  const defaultOffsets = useMemo(() => {
    if (isSignedIn && auth.profile?.defaultReminderOffsets.length) {
      return auth.profile.defaultReminderOffsets;
    }
    return JSON.parse(defaultOffsetsJson) as ReminderLeadOffset[];
  }, [isSignedIn, auth.profile, defaultOffsetsJson]);

  const setDefaultOffsets = useCallback(
    (offsets: ReminderLeadOffset[]) => {
      const saved = localPrefs.setDefaultReminderOffsets(offsets);
      if (auth.user) {
        void auth.updateCloudProfile({ default_reminder_offsets: saved });
      }
      notifyUiPrefs();
    },
    [auth]
  );

  const getContestOffsets = useCallback(
    (contestId: string): ReminderLeadOffset[] => {
      if (!isSignedIn) return [];
      const found = auth.cloudReminders.find((r) => r.contestId === contestId);
      return found ? found.offsets : [];
    },
    [isSignedIn, auth.cloudReminders]
  );

  const favoritesJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getFavorites()),
    () => "[]"
  );
  const favoritesSet = useMemo(() => {
    if (isSignedIn) return new Set(auth.cloudFavoriteContests);
    return new Set(JSON.parse(favoritesJson) as string[]);
  }, [isSignedIn, auth.cloudFavoriteContests, favoritesJson]);

  const mutedJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getMutedContests()),
    () => "[]"
  );
  const mutedSet = useMemo(
    () => new Set(JSON.parse(mutedJson) as string[]),
    [mutedJson]
  );

  const notificationLog: UnifiedNotificationLogItem[] = useMemo(() => {
    if (!isSignedIn) return [];
    return auth.notificationLog.map((l) => ({
      id: l.id,
      contestId: l.contestId,
      contestName: l.contestName ?? l.contestId,
      platform: l.platform ?? "Contest",
      offsetKey: l.offsetKey,
      channel: l.channel,
      status: l.status,
      deliveredAtMs: Date.parse(l.deliveredAt) || 0,
      errorMessage: l.errorMessage,
    }));
  }, [isSignedIn, auth.notificationLog]);

  const showCountdownInTitle = useSyncExternalStore<boolean>(
    subscribeClientPrefs,
    () => localPrefs.getShowCountdownInTitle(),
    () => true
  );
  const setShowCountdownInTitle = useCallback((enabled: boolean) => {
    localPrefs.setShowCountdownInTitle(enabled);
    notifyUiPrefs();
  }, []);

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
  const soundOn = isSignedIn && auth.profile ? auth.profile.soundEnabled : soundRaw === "true";

  const toggleSound = useCallback(() => {
    const next = !soundOn;
    localPrefs.setSoundEnabled(next);
    notifyUiPrefs();
    if (next) {
      void unlockBellAudio();
    }
    if (auth.user) {
      void auth.updateCloudProfile({ sound_enabled: next });
    }
  }, [soundOn, auth]);

  const toggleFavorite = useCallback(
    (c: Contest) => {
      if (auth.user) {
        void auth.toggleCloudFavoriteContest(c);
      } else {
        localPrefs.toggleFavorite(c.id);
        notifyUiPrefs();
      }
    },
    [auth]
  );

  const toggleMute = useCallback((c: Contest) => {
    localPrefs.toggleMutedContest(c.id);
    notifyUiPrefs();
  }, []);

  const scheduleNotification = useCallback(
    async (
      contest: Contest,
      onStatus?: (msg: string) => void,
      onBellStrike?: () => void,
      overrideOffsets?: ReminderLeadOffset[]
    ) => {
      if (!auth.user) {
        onStatus?.("Sign in with Google to get reminders.");
        return;
      }

      if (!canNotifyContest(contest)) {
        onStatus?.("Estimated contests never trigger notifications until confirmed.");
        return;
      }

      const alreadyScheduled = notifScheduled.has(contest.id);
      if (alreadyScheduled && !overrideOffsets) {
        await auth.deleteCloudReminder(contest.id);
        return;
      }

      const wasFirstReminder = notifScheduled.size === 0;
      const chosenOffsets =
        overrideOffsets && overrideOffsets.length > 0 ? overrideOffsets : defaultOffsets;

      await auth.upsertCloudReminder(contest, chosenOffsets, timezone);
      onBellStrike?.();

      if (wasFirstReminder && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(FIRST_REMINDER_PROMPT_EVENT));
      }

      onStatus?.(
        "Reminder saved. Alerts fire while ContestBell is open; Calendar/.ics exports always work."
      );
    },
    [auth, defaultOffsets, notifScheduled, timezone]
  );

  const toggleContestOffset = useCallback(
    async (
      contest: Contest,
      offset: ReminderLeadOffset,
      onStatus?: (msg: string) => void
    ) => {
      if (!auth.user) {
        onStatus?.("Sign in with Google to get reminders.");
        return;
      }
      if (!canNotifyContest(contest)) {
        onStatus?.("Estimated contests never trigger notifications until confirmed.");
        return;
      }

      const current = getContestOffsets(contest.id);
      const next = current.includes(offset)
        ? current.filter((x) => x !== offset)
        : [...current, offset];

      if (next.length === 0) {
        await auth.deleteCloudReminder(contest.id);
        return;
      }

      await auth.upsertCloudReminder(contest, next, timezone);
    },
    [auth, getContestOffsets, timezone]
  );

  const localPrevStatusJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getPrevContestStatuses()),
    () => "{}"
  );
  const prevContestStatuses = useMemo<Record<string, PrevContestStatusItem>>(
    () =>
      isSignedIn
        ? auth.cloudPrevContestStatuses
        : (JSON.parse(localPrevStatusJson) as Record<string, PrevContestStatusItem>),
    [isSignedIn, auth.cloudPrevContestStatuses, localPrevStatusJson]
  );

  const setPrevContestStatus = useCallback(
    (
      contestId: string,
      patch: { platform: string; contestName?: string; practiced?: boolean; savedForLater?: boolean }
    ) => {
      if (auth.user) {
        void auth.setCloudPrevContestStatus(contestId, patch);
      } else {
        localPrefs.setPrevContestStatus(contestId, patch);
        notifyUiPrefs();
      }
    },
    [auth]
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
    defaultOffsets,
    setDefaultOffsets,
    getContestOffsets,
    toggleContestOffset,
    favoritesSet,
    mutedSet,
    soundOn,
    toggleSound,
    showCountdownInTitle,
    setShowCountdownInTitle,
    toggleFavorite,
    toggleMute,
    notificationLog,
    prevContestStatuses,
    setPrevContestStatus,
    scheduleNotification,
  };
}
