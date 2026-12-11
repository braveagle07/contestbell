"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import useSWR from "swr";
import type { ApiResponse, Contest } from "@/app/types";
import { calibrateServerClock, useNow } from "@/lib/now";
import {
  DEFAULT_PALETTE,
  DEFAULT_REMINDER_OFFSETS,
  type LocalDeliveryLogEntry,
  PREFS_CHANGE_EVENT,
  type PaletteId,
  type PrevContestStatusItem,
  REMINDER_OFFSET_MS,
  type ReminderLeadOffset,
  type ThemeId,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";
import { ALL_PLATFORMS, BRAND_LOGOS } from "@/lib/platforms";
import { useAuth } from "@/lib/supabase/auth-context";
import { detectTimezone, formatDisplayTime, normalizeTimezone } from "@/lib/utils";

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

const OFFSET_TITLES: Record<ReminderLeadOffset, string> = {
  "24h": "Contest tomorrow",
  "1h": "Starts in 1 hour",
  "15m": "Starts in 15 minutes",
  at_start: "Contest starting now",
};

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
  const auth = useAuth();
  const isSignedIn = Boolean(auth.user);
  const timerMapRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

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

  const remindersJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getReminders()),
    () => "[]"
  );
  const notifScheduled = useMemo(() => {
    if (isSignedIn) {
      return new Set(auth.cloudReminders.filter((r) => !r.muted).map((r) => r.contestId));
    }
    return new Set(JSON.parse(remindersJson) as string[]);
  }, [isSignedIn, auth.cloudReminders, remindersJson]);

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
      if (isSignedIn) {
        const found = auth.cloudReminders.find((r) => r.contestId === contestId);
        return found ? found.offsets : [];
      }
      return localPrefs.getReminderOffsets(contestId);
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

  const localLogJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getNotificationLog()),
    () => "[]"
  );
  const notificationLog: UnifiedNotificationLogItem[] = useMemo(() => {
    if (isSignedIn) {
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
    }
    return JSON.parse(localLogJson) as LocalDeliveryLogEntry[];
  }, [isSignedIn, auth.notificationLog, localLogJson]);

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
    try {
      localStorage.setItem(STORAGE_SOUND, String(next));
      notifyUiPrefs();
    } catch {}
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

  const clearTimersForContest = useCallback((contestId: string) => {
    for (const [key, timer] of timerMapRef.current.entries()) {
      if (key.startsWith(`${contestId}::`)) {
        clearTimeout(timer);
        timerMapRef.current.delete(key);
      }
    }
  }, []);

  useEffect(() => {
    const timers = timerMapRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const armTimersForContest = useCallback(
    (contest: Contest, offsets: ReminderLeadOffset[]) => {
      clearTimersForContest(contest.id);
      if (!canNotifyContest(contest)) return false;
      if (typeof window === "undefined" || !("Notification" in window)) return false;
      if (Notification.permission !== "granted") return false;

      const start = contest.startMs ?? Date.parse(contest.startTime);
      const now = Date.now();
      let armedCount = 0;

      for (const offset of offsets) {
        const fireAt = start - REMINDER_OFFSET_MS[offset];
        const delay = fireAt - now;
        if (delay <= 0 || delay > 7 * 86_400_000) continue;

        const timerKey = `${contest.id}::${offset}`;
        const timer = setTimeout(() => {
          timerMapRef.current.delete(timerKey);
          const timeText = formatDisplayTime(start, timezone);
          new Notification(`${OFFSET_TITLES[offset]}: ${contest.name}`, {
            body: `${contest.platform} · ${timeText}`,
            icon: BRAND_LOGOS.icon192,
            tag: `${contest.id}-${offset}`,
          });

          if (auth.user) {
            void auth.appendCloudNotificationLog({
              contestId: contest.id,
              contestName: contest.name,
              platform: contest.platform,
              offsetKey: offset,
              channel: "browser_notification",
              status: "sent",
              scheduledForIso: new Date(fireAt).toISOString(),
            });
          } else {
            localPrefs.appendNotificationLog({
              contestId: contest.id,
              contestName: contest.name,
              platform: contest.platform,
              offsetKey: offset,
              channel: "browser_notification",
              status: "sent",
              deliveredAtMs: Date.now(),
            });
          }
        }, delay);
        timerMapRef.current.set(timerKey, timer);
        armedCount++;
      }

      return armedCount > 0;
    },
    [auth, clearTimersForContest, timezone]
  );

  const scheduleNotification = useCallback(
    async (
      contest: Contest,
      onStatus?: (msg: string) => void,
      onBellStrike?: () => void,
      overrideOffsets?: ReminderLeadOffset[]
    ) => {
      if (!canNotifyContest(contest)) {
        onStatus?.("Estimated contests never trigger notifications until confirmed.");
        return;
      }

      const alreadyScheduled = notifScheduled.has(contest.id);
      if (alreadyScheduled && !overrideOffsets) {
        clearTimersForContest(contest.id);
        if (auth.user) {
          await auth.deleteCloudReminder(contest.id);
        } else {
          localPrefs.removeReminder(contest.id);
          notifyUiPrefs();
        }
        return;
      }

      const chosenOffsets =
        overrideOffsets && overrideOffsets.length > 0 ? overrideOffsets : defaultOffsets;

      if (auth.user) {
        await auth.upsertCloudReminder(contest, chosenOffsets, timezone);
      } else {
        localPrefs.setReminderOffsets(contest.id, chosenOffsets);
        notifyUiPrefs();
      }
      onBellStrike?.();

      if (typeof window === "undefined" || !("Notification" in window)) {
        onStatus?.(
          "Reminder saved. Browser alerts unavailable here — enable Web Push (Home Screen app on iOS) or export .ics."
        );
        return;
      }

      let perm = Notification.permission;
      if (perm === "default") {
        try {
          perm = await Notification.requestPermission();
        } catch {
          perm = "denied";
        }
      }

      if (perm !== "granted") {
        onStatus?.(
          "Reminder saved to your schedule. Allow browser alerts or enable Web Push for background notifications."
        );
        return;
      }

      armTimersForContest(contest, chosenOffsets);
    },
    [
      armTimersForContest,
      auth,
      clearTimersForContest,
      defaultOffsets,
      notifScheduled,
      timezone,
    ]
  );

  const toggleContestOffset = useCallback(
    async (
      contest: Contest,
      offset: ReminderLeadOffset,
      onStatus?: (msg: string) => void
    ) => {
      if (!canNotifyContest(contest)) {
        onStatus?.("Estimated contests never trigger notifications until confirmed.");
        return;
      }

      const current = getContestOffsets(contest.id);
      const next = current.includes(offset)
        ? current.filter((x) => x !== offset)
        : [...current, offset];

      if (next.length === 0) {
        clearTimersForContest(contest.id);
        if (auth.user) {
          await auth.deleteCloudReminder(contest.id);
        } else {
          localPrefs.removeReminder(contest.id);
          notifyUiPrefs();
        }
        return;
      }

      if (auth.user) {
        await auth.upsertCloudReminder(contest, next, timezone);
      } else {
        localPrefs.setReminderOffsets(contest.id, next);
        notifyUiPrefs();
      }

      armTimersForContest(contest, next);
    },
    [armTimersForContest, auth, clearTimersForContest, getContestOffsets, timezone]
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
    toggleFavorite,
    toggleMute,
    notificationLog,
    prevContestStatuses,
    setPrevContestStatus,
    scheduleNotification,
  };
}
