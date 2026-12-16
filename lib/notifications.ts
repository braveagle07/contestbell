import type { Contest } from "@/app/types";
import { playBellChime } from "@/lib/bell-audio";
import { contestToSlug } from "@/lib/contest-slug";
import {
  REMINDER_OFFSET_MS,
  type ReminderLeadOffset,
  canNotifyContest,
} from "@/lib/prefs";
import { formatDisplayTime, getZoneAbbr } from "@/lib/utils";

export const INAPP_ALERTS_KEY = "cb-inapp-alerts";
export const FIRED_REMINDERS_KEY = "cb-fired-reminders";
export const NOTIF_INBOX_EVENT = "cb-notif-inbox-change";
export const FIRST_REMINDER_PROMPT_EVENT = "cb-first-reminder-prompt";
export const PUSH_PROMPT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export type NotificationStatusLabel = "On" | "Off" | "Blocked" | "Unsupported";

export interface NotificationStatusResult {
  state: NotificationStatusLabel;
  reason:
    | "subscribed"
    | "blocked"
    | "ios_home_screen"
    | "browser_unsupported"
    | "not_configured"
    | "ready_off";
}

export function getNotificationStatusState(input: {
  permission: NotificationPermission | "unsupported";
  supported: boolean;
  needsIosHomeScreenInstall: boolean;
  vapidConfigured: boolean;
  hasSubscription: boolean;
}): NotificationStatusResult {
  if (input.permission === "denied") {
    return { state: "Blocked", reason: "blocked" };
  }
  if (input.needsIosHomeScreenInstall) {
    return { state: "Unsupported", reason: "ios_home_screen" };
  }
  if (!input.supported) {
    return { state: "Unsupported", reason: "browser_unsupported" };
  }
  if (!input.vapidConfigured) {
    return { state: "Unsupported", reason: "not_configured" };
  }
  if (input.permission === "granted" && input.hasSubscription) {
    return { state: "On", reason: "subscribed" };
  }
  return { state: "Off", reason: "ready_off" };
}

export function shouldShowBackgroundAlertsPrompt(input: {
  isSignedIn: boolean;
  hasReminder: boolean;
  isOnRemindersPage: boolean;
  permission: NotificationPermission | "unsupported";
  supported: boolean;
  needsIosHomeScreenInstall: boolean;
  vapidConfigured: boolean;
  hasSubscription: boolean;
  dismissedAtMs: number | null;
  nowMs: number;
}): boolean {
  if (!input.isSignedIn) return false;
  if (input.permission === "granted" || input.permission === "denied") return false;
  if (input.hasSubscription) return false;
  if (!input.supported && !input.needsIosHomeScreenInstall) return false;
  if (!input.vapidConfigured && !input.needsIosHomeScreenInstall) return false;
  if (
    input.dismissedAtMs !== null &&
    input.nowMs - input.dismissedAtMs < PUSH_PROMPT_COOLDOWN_MS
  ) {
    return false;
  }
  return Boolean(input.isOnRemindersPage || input.hasReminder);
}

/** Allow a 15-minute window past the scheduled trigger time for live ticks. */
export const REMINDER_FIRE_WINDOW_MS = 15 * 60 * 1000;
/** Catch-up window on resume (visibilitychange/pageshow/focus/online): fire reminders missed up to 60 min ago. */
export const REMINDER_CATCHUP_WINDOW_MS = 60 * 60 * 1000;

export interface InAppNotificationItem {
  id: string;
  contestId: string;
  contestName: string;
  platform: string;
  slug: string;
  offsetKey: ReminderLeadOffset;
  title: string;
  body: string;
  firedAtMs: number;
  read: boolean;
  missedWhileAway?: boolean;
}

export interface DueReminderEvaluationInput {
  contests: Contest[];
  nowMs: number;
  scheduledIds: Set<string>;
  mutedIds: Set<string>;
  getOffsets: (contestId: string) => ReminderLeadOffset[];
  timezone: string;
  alreadyFiredKeys: Set<string>;
  catchUp?: boolean;
  catchUpWindowMs?: number;
}

export interface DueReminderTrigger {
  key: string;
  contest: Contest;
  offsetKey: ReminderLeadOffset;
  title: string;
  body: string;
  slug: string;
  fireAtMs: number;
  isMissedCatchUp?: boolean;
}

export function reminderFiredKey(contestId: string, offset: ReminderLeadOffset): string {
  return `${contestId}::${offset}`;
}

export function formatNotificationCopy(
  contest: Contest,
  offset: ReminderLeadOffset,
  timezone: string,
  nowMs: number
): { title: string; body: string } {
  const startText = formatDisplayTime(contest.startMs, timezone);
  const zoneAbbr = getZoneAbbr(timezone);
  const diffMin = Math.max(0, Math.round((contest.startMs - nowMs) / 60_000));

  if (offset === "at_start" || nowMs >= contest.startMs) {
    return {
      title: `${contest.name} is live now`,
      body: `${contest.platform} · Started at ${startText} (${zoneAbbr})`,
    };
  }

  let leadText: string;
  if (diffMin <= 1) {
    leadText = "starts in less than 1 minute";
  } else if (diffMin < 60) {
    leadText = `starts in ${diffMin} minutes`;
  } else if (diffMin === 60 || offset === "1h") {
    leadText = "starts in 1 hour";
  } else if (offset === "24h") {
    leadText = "starts in 24 hours";
  } else {
    const hrs = Math.round(diffMin / 60);
    leadText = `starts in ${hrs} hour${hrs === 1 ? "" : "s"}`;
  }

  return {
    title: `${contest.name} ${leadText}`,
    body: `${contest.platform} · Starts ${startText}`,
  };
}

/**
 * Pure evaluator returning confirmed, non-muted due reminder triggers that have not fired yet.
 */
export function evaluateDueReminders(
  input: DueReminderEvaluationInput
): DueReminderTrigger[] {
  const {
    contests,
    nowMs,
    scheduledIds,
    mutedIds,
    getOffsets,
    timezone,
    alreadyFiredKeys,
    catchUp = false,
    catchUpWindowMs = REMINDER_CATCHUP_WINDOW_MS,
  } = input;

  const triggers: DueReminderTrigger[] = [];
  const maxWindowMs = catchUp
    ? Math.max(REMINDER_FIRE_WINDOW_MS, catchUpWindowMs)
    : REMINDER_FIRE_WINDOW_MS;

  for (const contest of contests) {
    if (!canNotifyContest(contest)) continue;
    if (mutedIds.has(contest.id)) continue;
    if (!scheduledIds.has(contest.id)) continue;
    if (contest.endMs <= nowMs) continue;

    const offsets = getOffsets(contest.id);
    for (const offsetKey of offsets) {
      const key = reminderFiredKey(contest.id, offsetKey);
      if (alreadyFiredKeys.has(key)) continue;

      const fireAtMs = contest.startMs - REMINDER_OFFSET_MS[offsetKey];
      const elapsedSinceFire = nowMs - fireAtMs;
      if (elapsedSinceFire < 0 || elapsedSinceFire > maxWindowMs) {
        continue;
      }

      const isMissedCatchUp = catchUp && elapsedSinceFire > REMINDER_FIRE_WINDOW_MS;
      const base = formatNotificationCopy(contest, offsetKey, timezone, nowMs);
      triggers.push({
        key,
        contest,
        offsetKey,
        title: base.title,
        body: isMissedCatchUp ? `Missed while you were away · ${base.body}` : base.body,
        slug: contestToSlug(contest),
        fireAtMs,
        isMissedCatchUp,
      });
    }
  }

  return triggers;
}

function notifyInboxChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(NOTIF_INBOX_EVENT));
  }
}

export function loadFiredReminderKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(FIRED_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function persistFiredReminderKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = loadFiredReminderKeys();
    if (current.has(key)) return;
    current.add(key);
    // Keep last 200 keys bounded
    const list = Array.from(current).slice(-200);
    window.localStorage.setItem(FIRED_REMINDERS_KEY, JSON.stringify(list));
    notifyInboxChanged();
  } catch {}
}

export function loadInAppAlerts(): InAppNotificationItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(INAPP_ALERTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is InAppNotificationItem =>
        Boolean(x) &&
        typeof x === "object" &&
        typeof (x as InAppNotificationItem).id === "string" &&
        typeof (x as InAppNotificationItem).title === "string"
    );
  } catch {
    return [];
  }
}

export function appendInAppAlert(item: InAppNotificationItem): InAppNotificationItem[] {
  if (typeof window === "undefined") return [];
  const current = loadInAppAlerts();
  if (current.some((a) => a.id === item.id)) return current;
  const next = [item, ...current].slice(0, 30);
  try {
    window.localStorage.setItem(INAPP_ALERTS_KEY, JSON.stringify(next));
    notifyInboxChanged();
  } catch {}
  return next;
}

export function markAllInAppAlertsRead(): InAppNotificationItem[] {
  if (typeof window === "undefined") return [];
  const current = loadInAppAlerts();
  const next = current.map((a) => (a.read ? a : { ...a, read: true }));
  try {
    window.localStorage.setItem(INAPP_ALERTS_KEY, JSON.stringify(next));
    notifyInboxChanged();
  } catch {}
  return next;
}

export function markInAppAlertRead(id: string): InAppNotificationItem[] {
  if (typeof window === "undefined") return [];
  const current = loadInAppAlerts();
  const next = current.map((a) => (a.id === id ? { ...a, read: true } : a));
  try {
    window.localStorage.setItem(INAPP_ALERTS_KEY, JSON.stringify(next));
    notifyInboxChanged();
  } catch {}
  return next;
}

export function clearNotificationInboxStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(INAPP_ALERTS_KEY);
    window.localStorage.removeItem(FIRED_REMINDERS_KEY);
    notifyInboxChanged();
  } catch {}
}

export function getBrowserNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function sendTestBrowserNotification(
  timezone: string,
  options?: { soundOn?: boolean }
): Promise<{
  ok: boolean;
  permission: NotificationPermission | "unsupported";
  message: string;
}> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return {
      ok: false,
      permission: "unsupported",
      message: "Browser notifications are not supported in this browser. Export .ics or use Calendar instead.",
    };
  }

  const perm = Notification.permission;

  if (perm === "denied") {
    return {
      ok: false,
      permission: "denied",
      message: "Notifications are blocked in your browser settings.",
    };
  }

  if (perm !== "granted") {
    return {
      ok: false,
      permission: perm,
      message: "Click Enable alerts above to turn on browser notifications first.",
    };
  }

  const nowStr = formatDisplayTime(Date.now(), timezone);
  const title = "ContestBell Test Alert";
  const body = `In-tab notifications are active (${nowStr}). Keep ContestBell open to receive scheduled alerts.`;

  new Notification(title, {
    body,
    icon: "/logos/brand/icon-192.png",
    tag: `contestbell-test-${Date.now()}`,
  });

  if (options?.soundOn ?? true) {
    void playBellChime({ respectMute: true });
  }

  appendInAppAlert({
    id: `test-${Date.now()}`,
    contestId: "test",
    contestName: "Test notification",
    platform: "ContestBell",
    slug: "",
    offsetKey: "at_start",
    title,
    body,
    firedAtMs: Date.now(),
    read: false,
  });

  return {
    ok: true,
    permission: "granted",
    message: "Test notification sent. You should see both an OS/browser alert and an in-app bell alert.",
  };
}
