import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Contest } from "@/app/types";
import {
  DEFAULT_PALETTE,
  DEFAULT_REMINDER_OFFSETS,
  PaletteId,
  type PrevContestStatusItem,
  ReminderLeadOffset,
  ThemeId,
  canNotifyContest,
  localPrefs,
  normalizeReminderOffsets,
} from "@/lib/prefs";

export interface UserProfileRecord {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  timezone: string;
  palette: PaletteId;
  theme: ThemeId;
  soundEnabled: boolean;
  defaultReminderOffsets: ReminderLeadOffset[];
  pushEnabled: boolean;
  localImportedAt: string | null;
}

export interface CloudReminderRecord {
  id: string;
  contestId: string;
  contestName: string;
  platform: string;
  contestUrl: string | null;
  startMs: number;
  endMs: number;
  confidence: "confirmed";
  offsets: ReminderLeadOffset[];
  timezone: string;
  muted: boolean;
}

export interface CloudNotificationLogRecord {
  id: string;
  contestId: string;
  contestName: string | null;
  platform: string | null;
  offsetKey: ReminderLeadOffset;
  channel: "web_push" | "browser_notification" | "in_app";
  status: "sent" | "failed" | "skipped";
  deliveredAt: string;
  errorMessage: string | null;
}

export interface LocalImportSummary {
  reminderIds: string[];
  favoriteContestIds: string[];
  favoritePlatforms: string[];
  offsetsByContest: Record<string, ReminderLeadOffset[]>;
  defaultOffsets: ReminderLeadOffset[];
  timezone: string | null;
  palette: PaletteId;
  theme: ThemeId;
}

export interface CloudUserSnapshot {
  profile: UserProfileRecord;
  reminders: CloudReminderRecord[];
  favoriteContests: string[];
  favoritePlatforms: string[];
  notificationLog: CloudNotificationLogRecord[];
  pushEndpointCount: number;
  prevContestStatuses: Record<string, PrevContestStatusItem>;
}

export function extractBasicProfile(user: User): {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
} {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    typeof meta.full_name === "string"
      ? meta.full_name
      : typeof meta.name === "string"
        ? meta.name
        : null;
  const rawAvatar =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;

  return {
    id: user.id,
    email: user.email ?? null,
    displayName: rawName,
    avatarUrl: rawAvatar,
  };
}

export function collectLocalImportSummary(): LocalImportSummary {
  const reminderIds = localPrefs.getReminders();
  const offsetsByContest: Record<string, ReminderLeadOffset[]> = {};
  for (const id of reminderIds) {
    offsetsByContest[id] = localPrefs.getReminderOffsets(id);
  }
  return {
    reminderIds,
    favoriteContestIds: localPrefs.getFavorites(),
    favoritePlatforms: localPrefs.getSelectedPlatforms(),
    offsetsByContest,
    defaultOffsets: localPrefs.getDefaultReminderOffsets(),
    timezone: localPrefs.getTimezone(),
    palette: localPrefs.getPalette(),
    theme: localPrefs.getTheme(),
  };
}

export function hasPendingLocalData(summary: LocalImportSummary): boolean {
  return (
    summary.reminderIds.length > 0 ||
    summary.favoriteContestIds.length > 0 ||
    summary.favoritePlatforms.length > 0
  );
}

/**
 * Loads the signed-in user's profile, favorites, reminders, push count, and delivery log.
 */
export async function loadCloudUserSnapshot(
  supabase: SupabaseClient,
  user: User
): Promise<CloudUserSnapshot> {
  const basic = extractBasicProfile(user);

  const [profileRes, favRes, remRes, logRes, pushRes, prevStatusRes] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, email, display_name, avatar_url, timezone, palette, theme, sound_enabled, default_reminder_offsets, push_enabled, local_imported_at"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("favorites").select("kind, target_id").eq("user_id", user.id),
    supabase
      .from("reminders")
      .select(
        "id, contest_id, contest_name, platform, contest_url, start_ms, end_ms, confidence, offsets, timezone, muted"
      )
      .eq("user_id", user.id)
      .order("start_ms", { ascending: true }),
    supabase
      .from("notification_log")
      .select(
        "id, contest_id, contest_name, platform, offset_key, channel, status, delivered_at, error_message"
      )
      .eq("user_id", user.id)
      .order("delivered_at", { ascending: false })
      .limit(30),
    supabase
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
    supabase
      .from("prev_contest_status")
      .select("contest_id, platform, contest_name, practiced, saved_for_later, updated_at")
      .eq("user_id", user.id),
  ]);

  let row = profileRes.data;
  if (!row) {
    // Ensure a row exists with ONLY basic profile + email
    const { data: inserted } = await supabase
      .from("profiles")
      .upsert(
        {
          id: basic.id,
          email: basic.email,
          display_name: basic.displayName,
          avatar_url: basic.avatarUrl,
        },
        { onConflict: "id" }
      )
      .select(
        "id, email, display_name, avatar_url, timezone, palette, theme, sound_enabled, default_reminder_offsets, push_enabled, local_imported_at"
      )
      .maybeSingle();
    row = inserted ?? null;
  }

  const profile: UserProfileRecord = {
    id: basic.id,
    email: row?.email ?? basic.email,
    displayName: row?.display_name ?? basic.displayName,
    avatarUrl: row?.avatar_url ?? basic.avatarUrl,
    timezone: row?.timezone ?? "Asia/Kolkata",
    palette:
      row?.palette === "forest" ||
      row?.palette === "violet" ||
      row?.palette === "copper" ||
      row?.palette === "arctic" ||
      row?.palette === "graphite"
        ? (row.palette as PaletteId)
        : DEFAULT_PALETTE,
    theme: row?.theme === "light" ? "light" : "dark",
    soundEnabled: Boolean(row?.sound_enabled),
    defaultReminderOffsets: (() => {
      const norm = normalizeReminderOffsets(row?.default_reminder_offsets);
      return norm.length > 0 ? norm : [...DEFAULT_REMINDER_OFFSETS];
    })(),
    pushEnabled: Boolean(row?.push_enabled),
    localImportedAt: row?.local_imported_at ?? null,
  };

  const favoriteContests: string[] = [];
  const favoritePlatforms: string[] = [];
  for (const fav of favRes.data ?? []) {
    if (fav.kind === "contest" && typeof fav.target_id === "string") {
      if (!favoriteContests.includes(fav.target_id)) favoriteContests.push(fav.target_id);
    } else if (fav.kind === "platform" && typeof fav.target_id === "string") {
      if (!favoritePlatforms.includes(fav.target_id)) favoritePlatforms.push(fav.target_id);
    }
  }

  const reminders: CloudReminderRecord[] = (remRes.data ?? []).map((r) => ({
    id: r.id,
    contestId: r.contest_id,
    contestName: r.contest_name,
    platform: r.platform,
    contestUrl: r.contest_url ?? null,
    startMs: Number(r.start_ms),
    endMs: Number(r.end_ms),
    confidence: "confirmed",
    offsets: (() => {
      const norm = normalizeReminderOffsets(r.offsets);
      return norm.length > 0 ? norm : [...DEFAULT_REMINDER_OFFSETS];
    })(),
    timezone: r.timezone ?? profile.timezone,
    muted: Boolean(r.muted),
  }));

  const notificationLog: CloudNotificationLogRecord[] = (logRes.data ?? []).map((l) => ({
    id: l.id,
    contestId: l.contest_id,
    contestName: l.contest_name ?? null,
    platform: l.platform ?? null,
    offsetKey: l.offset_key as ReminderLeadOffset,
    channel: l.channel,
    status: l.status,
    deliveredAt: l.delivered_at,
    errorMessage: l.error_message ?? null,
  }));

  const prevContestStatuses: Record<string, PrevContestStatusItem> = {};
  for (const rowItem of prevStatusRes.data ?? []) {
    if (typeof rowItem.contest_id !== "string") continue;
    prevContestStatuses[rowItem.contest_id] = {
      contestId: rowItem.contest_id,
      platform: rowItem.platform ?? "",
      contestName: rowItem.contest_name ?? undefined,
      practiced: Boolean(rowItem.practiced),
      savedForLater: Boolean(rowItem.saved_for_later),
      updatedAtMs: Date.parse(rowItem.updated_at ?? "") || Date.now(),
    };
  }

  return {
    profile,
    reminders,
    favoriteContests,
    favoritePlatforms,
    notificationLog,
    pushEndpointCount: pushRes.count ?? 0,
    prevContestStatuses,
  };
}

/**
 * Merges signed-out local data into Postgres cleanly using ignoreDuplicates
 * so zero duplicate rows are created. Estimated (EST.) contests are never imported as reminders.
 */
export async function importLocalBundleToCloud(
  supabase: SupabaseClient,
  user: User,
  contests: Contest[],
  summary: LocalImportSummary
): Promise<{ importedReminders: number; importedFavorites: number }> {
  const contestMap = new Map(contests.map((c) => [c.id, c]));

  const favRows = [
    ...summary.favoritePlatforms.map((platform) => ({
      user_id: user.id,
      kind: "platform" as const,
      target_id: platform,
      title: platform,
      platform,
    })),
    ...summary.favoriteContestIds.map((cid) => {
      const c = contestMap.get(cid);
      return {
        user_id: user.id,
        kind: "contest" as const,
        target_id: cid,
        title: c?.name ?? cid,
        platform: c?.platform ?? null,
      };
    }),
  ];

  if (favRows.length > 0) {
    await supabase
      .from("favorites")
      .upsert(favRows, { onConflict: "user_id,kind,target_id", ignoreDuplicates: true });
  }

  const reminderRows = summary.reminderIds
    .map((cid) => contestMap.get(cid))
    .filter((c): c is Contest => Boolean(c))
    .filter((c) => canNotifyContest(c))
    .map((c) => {
      const offsets = summary.offsetsByContest[c.id];
      return {
        user_id: user.id,
        contest_id: c.id,
        contest_name: c.name,
        platform: c.platform,
        contest_url: c.url || null,
        start_ms: c.startMs,
        end_ms: c.endMs,
        confidence: "confirmed" as const,
        offsets:
          offsets && offsets.length > 0 ? offsets : summary.defaultOffsets,
        timezone: summary.timezone ?? "Asia/Kolkata",
        muted: false,
      };
    });

  if (reminderRows.length > 0) {
    await supabase
      .from("reminders")
      .upsert(reminderRows, { onConflict: "user_id,contest_id", ignoreDuplicates: true });
  }

  await supabase
    .from("profiles")
    .update({
      timezone: summary.timezone ?? "Asia/Kolkata",
      palette: summary.palette,
      theme: summary.theme,
      default_reminder_offsets: summary.defaultOffsets,
      local_imported_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  return {
    importedReminders: reminderRows.length,
    importedFavorites: favRows.length,
  };
}
