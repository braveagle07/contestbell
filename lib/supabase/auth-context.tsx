"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import type { Contest } from "@/app/types";
import { performSignOutSequence, unsubscribeBrowserFromWebPush } from "@/lib/push";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  type CloudNotificationLogRecord,
  type CloudReminderRecord,
  type LocalImportSummary,
  type UserProfileRecord,
  collectLocalImportSummary,
  hasPendingLocalData,
  importLocalBundleToCloud,
  loadCloudUserSnapshot,
} from "@/lib/supabase/sync";
import {
  DEFAULT_REMINDER_OFFSETS,
  type PaletteId,
  type PrevContestStatusItem,
  type ReminderLeadOffset,
  type ThemeId,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";

export interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  user: User | null;
  profile: UserProfileRecord | null;
  cloudReminders: CloudReminderRecord[];
  cloudFavoriteContests: string[];
  cloudFavoritePlatforms: string[];
  notificationLog: CloudNotificationLogRecord[];
  pushEndpointCount: number;
  cloudPrevContestStatuses: Record<string, PrevContestStatusItem>;
  pendingImport: LocalImportSummary | null;
  importing: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: (nextPath?: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccountData: () => Promise<{ ok: boolean; error?: string }>;
  confirmLocalImport: (contests?: Contest[]) => Promise<void>;
  dismissLocalImport: () => Promise<void>;
  refreshCloudState: () => Promise<void>;
  updateCloudProfile: (patch: Partial<{
    timezone: string;
    palette: PaletteId;
    theme: ThemeId;
    sound_enabled: boolean;
    default_reminder_offsets: ReminderLeadOffset[];
    push_enabled: boolean;
  }>) => Promise<void>;
  upsertCloudReminder: (
    contest: Contest,
    offsets: ReminderLeadOffset[],
    timezone: string
  ) => Promise<void>;
  deleteCloudReminder: (contestId: string) => Promise<void>;
  toggleCloudFavoriteContest: (contest: Contest) => Promise<void>;
  setCloudFavoritePlatforms: (platforms: string[]) => Promise<void>;
  appendCloudNotificationLog: (entry: {
    contestId: string;
    contestName: string;
    platform: string;
    offsetKey: ReminderLeadOffset;
    channel: "browser_notification" | "web_push" | "in_app";
    status: "sent" | "failed" | "skipped";
    scheduledForIso?: string;
    errorMessage?: string;
  }) => Promise<void>;
  setCloudPrevContestStatus: (
    contestId: string,
    patch: { platform: string; contestName?: string; practiced?: boolean; savedForLater?: boolean }
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [loading, setLoading] = useState<boolean>(configured);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [cloudReminders, setCloudReminders] = useState<CloudReminderRecord[]>([]);
  const [cloudFavoriteContests, setCloudFavoriteContests] = useState<string[]>([]);
  const [cloudFavoritePlatforms, setCloudFavoritePlatformsState] = useState<string[]>([]);
  const [notificationLog, setNotificationLog] = useState<CloudNotificationLogRecord[]>([]);
  const [pushEndpointCount, setPushEndpointCount] = useState<number>(0);
  const [cloudPrevContestStatuses, setCloudPrevContestStatuses] = useState<
    Record<string, PrevContestStatusItem>
  >({});
  const [pendingImport, setPendingImport] = useState<LocalImportSummary | null>(null);
  const [importing, setImporting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const resetCloudState = useCallback(() => {
    setUser(null);
    setProfile(null);
    setCloudReminders([]);
    setCloudFavoriteContests([]);
    setCloudFavoritePlatformsState([]);
    setNotificationLog([]);
    setPushEndpointCount(0);
    setCloudPrevContestStatuses({});
    setPendingImport(null);
  }, []);

  const hydrateForUser = useCallback(
    async (nextUser: User | null) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !nextUser) {
        resetCloudState();
        setLoading(false);
        return;
      }

      try {
        const snapshot = await loadCloudUserSnapshot(supabase, nextUser);
        setUser(nextUser);
        setProfile(snapshot.profile);
        setCloudReminders(snapshot.reminders);
        setCloudFavoriteContests(snapshot.favoriteContests);
        setCloudFavoritePlatformsState(snapshot.favoritePlatforms);
        setNotificationLog(snapshot.notificationLog);
        setPushEndpointCount(snapshot.pushEndpointCount);
        setCloudPrevContestStatuses(snapshot.prevContestStatuses);

        // Apply account visual & sound prefs locally without re-prompting
        localPrefs.setPalette(snapshot.profile.palette);
        localPrefs.setTheme(snapshot.profile.theme);
        localPrefs.setSoundEnabled(snapshot.profile.soundEnabled);

        // Offer one-confirm import on first sign-in if local items exist
        if (!snapshot.profile.localImportedAt) {
          const summary = collectLocalImportSummary();
          setPendingImport(hasPendingLocalData(summary) ? summary : null);
        } else {
          setPendingImport(null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to load account workspace.";
        setAuthError(msg);
      } finally {
        setLoading(false);
      }
    },
    [resetCloudState]
  );

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!cancelled) void hydrateForUser(data.user ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          resetCloudState();
          setLoading(false);
        }
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        resetCloudState();
        setLoading(false);
        return;
      }
      void hydrateForUser(session.user);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, [hydrateForUser, resetCloudState]);

  const signInWithGoogle = useCallback(async (nextPath = "/") => {
    setAuthError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      console.error(
        "[ContestBell] Auth configuration missing: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set."
      );
      setAuthError("Sign-in isn't available right now. Please try again later.");
      return;
    }

    const origin = window.location.origin;
    const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        // Basic profile + email scopes only
        scopes: "openid email profile",
        redirectTo,
      },
    });

    if (error) {
      setAuthError(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    const supabase = getSupabaseBrowserClient();
    await performSignOutSequence({
      stopInTabEngine: resetCloudState,
      unsubscribePush: () => unsubscribeBrowserFromWebPush({ onlyIfEndpoint: true }),
      supabaseSignOut: async () => {
        if (supabase) await supabase.auth.signOut();
      },
      clearLocalState: () => {
        localPrefs.clearAccountSessionState();
      },
    });
  }, [resetCloudState]);

  const deleteAccountData = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setAuthError(null);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          error: payload.error ?? "Could not delete your account data right now. Please try again.",
        };
      }
      const supabase = getSupabaseBrowserClient();
      if (supabase) {
        await supabase.auth.signOut().catch(() => null);
      }
      resetCloudState();
      localPrefs.clearAccountSessionState();
      return { ok: true };
    } catch (err) {
      console.error("[ContestBell] Account deletion request failed:", err);
      return {
        ok: false,
        error: "Could not delete your account data right now. Please try again.",
      };
    }
  }, [resetCloudState]);

  const refreshCloudState = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user) return;
    await hydrateForUser(user);
  }, [user, hydrateForUser]);

  const confirmLocalImport = useCallback(
    async (contests?: Contest[]) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user || !pendingImport) return;
      setImporting(true);
      try {
        let resolvedContests = contests ?? [];
        if (resolvedContests.length === 0) {
          const res = await fetch("/api/contests").catch(() => null);
          if (res?.ok) {
            const payload = (await res.json()) as { contests?: Contest[] };
            resolvedContests = payload.contests ?? [];
          }
        }
        await importLocalBundleToCloud(supabase, user, resolvedContests, pendingImport);
        setPendingImport(null);
        await hydrateForUser(user);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : "Failed to import local workspace.");
      } finally {
        setImporting(false);
      }
    },
    [user, pendingImport, hydrateForUser]
  );

  const dismissLocalImport = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    setPendingImport(null);
    if (!supabase || !user) return;
    const nowIso = new Date().toISOString();
    await supabase.from("profiles").update({ local_imported_at: nowIso }).eq("id", user.id);
    setProfile((prev) => (prev ? { ...prev, localImportedAt: nowIso } : prev));
  }, [user]);

  const updateCloudProfile = useCallback(
    async (
      patch: Partial<{
        timezone: string;
        palette: PaletteId;
        theme: ThemeId;
        sound_enabled: boolean;
        default_reminder_offsets: ReminderLeadOffset[];
        push_enabled: boolean;
      }>
    ) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      setProfile((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          timezone: patch.timezone ?? prev.timezone,
          palette: patch.palette ?? prev.palette,
          theme: patch.theme ?? prev.theme,
          soundEnabled: patch.sound_enabled ?? prev.soundEnabled,
          defaultReminderOffsets: patch.default_reminder_offsets ?? prev.defaultReminderOffsets,
          pushEnabled: patch.push_enabled ?? prev.pushEnabled,
        };
      });
      await supabase.from("profiles").update(patch).eq("id", user.id);
    },
    [user]
  );

  const upsertCloudReminder = useCallback(
    async (contest: Contest, offsets: ReminderLeadOffset[], timezone: string) => {
      if (!canNotifyContest(contest)) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      const finalOffsets = offsets.length > 0 ? offsets : [...DEFAULT_REMINDER_OFFSETS];

      setCloudReminders((prev) => {
        const filtered = prev.filter((r) => r.contestId !== contest.id);
        return [
          ...filtered,
          {
            id: prev.find((r) => r.contestId === contest.id)?.id ?? contest.id,
            contestId: contest.id,
            contestName: contest.name,
            platform: contest.platform,
            contestUrl: contest.url || null,
            startMs: contest.startMs,
            endMs: contest.endMs,
            confidence: "confirmed" as const,
            offsets: finalOffsets,
            timezone,
            muted: false,
          },
        ].sort((a, b) => a.startMs - b.startMs);
      });

      await supabase.from("reminders").upsert(
        {
          user_id: user.id,
          contest_id: contest.id,
          contest_name: contest.name,
          platform: contest.platform,
          contest_url: contest.url || null,
          start_ms: contest.startMs,
          end_ms: contest.endMs,
          confidence: "confirmed",
          offsets: finalOffsets,
          timezone,
          muted: false,
        },
        { onConflict: "user_id,contest_id" }
      );
    },
    [user]
  );

  const deleteCloudReminder = useCallback(
    async (contestId: string) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      setCloudReminders((prev) => prev.filter((r) => r.contestId !== contestId));
      await supabase
        .from("reminders")
        .delete()
        .eq("user_id", user.id)
        .eq("contest_id", contestId);
    },
    [user]
  );

  const toggleCloudFavoriteContest = useCallback(
    async (contest: Contest) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      const isCurrentlyFav = cloudFavoriteContests.includes(contest.id);
      if (isCurrentlyFav) {
        setCloudFavoriteContests((prev) => prev.filter((id) => id !== contest.id));
        await supabase
          .from("favorites")
          .delete()
          .eq("user_id", user.id)
          .eq("kind", "contest")
          .eq("target_id", contest.id);
      } else {
        setCloudFavoriteContests((prev) =>
          prev.includes(contest.id) ? prev : [...prev, contest.id]
        );
        await supabase.from("favorites").upsert(
          {
            user_id: user.id,
            kind: "contest",
            target_id: contest.id,
            title: contest.name,
            platform: contest.platform,
          },
          { onConflict: "user_id,kind,target_id", ignoreDuplicates: true }
        );
      }
    },
    [user, cloudFavoriteContests]
  );

  const setCloudFavoritePlatforms = useCallback(
    async (platforms: string[]) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      const clean = Array.from(new Set(platforms));
      setCloudFavoritePlatformsState(clean);

      await supabase
        .from("favorites")
        .delete()
        .eq("user_id", user.id)
        .eq("kind", "platform");

      if (clean.length > 0) {
        await supabase.from("favorites").upsert(
          clean.map((p) => ({
            user_id: user.id,
            kind: "platform" as const,
            target_id: p,
            title: p,
            platform: p,
          })),
          { onConflict: "user_id,kind,target_id", ignoreDuplicates: true }
        );
      }
    },
    [user]
  );

  const appendCloudNotificationLog = useCallback(
    async (entry: {
      contestId: string;
      contestName: string;
      platform: string;
      offsetKey: ReminderLeadOffset;
      channel: "browser_notification" | "web_push" | "in_app";
      status: "sent" | "failed" | "skipped";
      scheduledForIso?: string;
      errorMessage?: string;
    }) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      const { data } = await supabase
        .from("notification_log")
        .upsert(
          {
            user_id: user.id,
            contest_id: entry.contestId,
            contest_name: entry.contestName,
            platform: entry.platform,
            offset_key: entry.offsetKey,
            channel: entry.channel,
            status: entry.status,
            scheduled_for: entry.scheduledForIso ?? null,
            error_message: entry.errorMessage ?? null,
          },
          { onConflict: "user_id,contest_id,offset_key,channel", ignoreDuplicates: true }
        )
        .select(
          "id, contest_id, contest_name, platform, offset_key, channel, status, delivered_at, error_message"
        )
        .maybeSingle();

      if (data) {
        setNotificationLog((prev) => [
          {
            id: data.id,
            contestId: data.contest_id,
            contestName: data.contest_name ?? null,
            platform: data.platform ?? null,
            offsetKey: data.offset_key as ReminderLeadOffset,
            channel: data.channel,
            status: data.status,
            deliveredAt: data.delivered_at,
            errorMessage: data.error_message ?? null,
          },
          ...prev.filter((p) => p.id !== data.id),
        ]);
      }
    },
    [user]
  );

  const setCloudPrevContestStatus = useCallback(
    async (
      contestId: string,
      patch: { platform: string; contestName?: string; practiced?: boolean; savedForLater?: boolean }
    ) => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase || !user) return;
      const existing = cloudPrevContestStatuses[contestId];
      const next: PrevContestStatusItem = {
        contestId,
        platform: patch.platform,
        contestName: patch.contestName ?? existing?.contestName,
        practiced: patch.practiced ?? existing?.practiced ?? false,
        savedForLater: patch.savedForLater ?? existing?.savedForLater ?? false,
        updatedAtMs: Date.now(),
      };
      setCloudPrevContestStatuses((prev) => ({ ...prev, [contestId]: next }));
      await supabase.from("prev_contest_status").upsert(
        {
          user_id: user.id,
          contest_id: contestId,
          platform: next.platform,
          contest_name: next.contestName ?? null,
          practiced: next.practiced,
          saved_for_later: next.savedForLater,
        },
        { onConflict: "user_id,contest_id" }
      );
    },
    [user, cloudPrevContestStatuses]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      loading,
      user,
      profile,
      cloudReminders,
      cloudFavoriteContests,
      cloudFavoritePlatforms,
      notificationLog,
      pushEndpointCount,
      cloudPrevContestStatuses,
      pendingImport,
      importing,
      authError,
      clearAuthError: () => setAuthError(null),
      signInWithGoogle,
      signOut,
      deleteAccountData,
      confirmLocalImport,
      dismissLocalImport,
      refreshCloudState,
      updateCloudProfile,
      upsertCloudReminder,
      deleteCloudReminder,
      toggleCloudFavoriteContest,
      setCloudFavoritePlatforms,
      appendCloudNotificationLog,
      setCloudPrevContestStatus,
    }),
    [
      configured,
      loading,
      user,
      profile,
      cloudReminders,
      cloudFavoriteContests,
      cloudFavoritePlatforms,
      notificationLog,
      pushEndpointCount,
      cloudPrevContestStatuses,
      pendingImport,
      importing,
      authError,
      signInWithGoogle,
      signOut,
      deleteAccountData,
      confirmLocalImport,
      dismissLocalImport,
      refreshCloudState,
      updateCloudProfile,
      upsertCloudReminder,
      deleteCloudReminder,
      toggleCloudFavoriteContest,
      setCloudFavoritePlatforms,
      appendCloudNotificationLog,
      setCloudPrevContestStatus,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
