import type { Contest } from "@/app/types";
import { contestToSlug } from "@/lib/contest-slug";
import { REMINDER_OFFSET_MS, type ReminderLeadOffset } from "@/lib/prefs";

export const DISPATCH_WINDOW_PAST_MS = 20 * 60 * 1000;
export const DISPATCH_WINDOW_FUTURE_MS = 5 * 60 * 1000;
export const MAX_POST_START_DISPATCH_MS = 10 * 60 * 1000;

export interface StoredReminderRow {
  id: string;
  user_id: string;
  contest_id: string;
  contest_name: string;
  platform: string;
  contest_url: string | null;
  start_ms: number;
  end_ms: number;
  confidence: string;
  offsets: string[];
  timezone: string;
  muted: boolean;
}

export interface DuePushDispatch {
  reminderId: string;
  userId: string;
  contestId: string;
  contestName: string;
  platform: string;
  targetUrl: string;
  startMs: number;
  offsetKey: ReminderLeadOffset;
  timezone: string;
  dedupeKey: string;
}

export function pushLogDedupeKey(
  userId: string,
  contestId: string,
  offsetKey: string
): string {
  return `${userId}::${contestId}::${offsetKey}`;
}

function isValidOffset(raw: string): raw is ReminderLeadOffset {
  return raw === "24h" || raw === "1h" || raw === "15m" || raw === "at_start";
}

/**
 * Pure dispatcher planner: matches confirmed active/upcoming contests against each user's
 * non-muted confirmed reminders within [nowMs - 20m, nowMs + 5m], never dispatching once
 * the contest started more than 10 minutes ago, and deduplicating across repeated ticks.
 */
export function selectDuePushDispatches(params: {
  confirmedContests: Contest[];
  reminders: StoredReminderRow[];
  sentLogKeys: Set<string>;
  nowMs: number;
  windowPastMs?: number;
  windowFutureMs?: number;
}): DuePushDispatch[] {
  const {
    confirmedContests,
    reminders,
    sentLogKeys,
    nowMs,
    windowPastMs = DISPATCH_WINDOW_PAST_MS,
    windowFutureMs = DISPATCH_WINDOW_FUTURE_MS,
  } = params;

  const contestById = new Map<string, Contest>();
  for (const c of confirmedContests) {
    if (c.confidence === "confirmed" && c.endMs > nowMs) {
      contestById.set(c.id, c);
    }
  }

  const due: DuePushDispatch[] = [];
  const plannedKeys = new Set<string>();

  for (const r of reminders) {
    if (r.muted || r.confidence !== "confirmed") continue;

    const liveContest = contestById.get(r.contest_id);
    if (!liveContest) {
      // Fall back to stored confirmed reminder only if still active
      if (Number(r.end_ms) <= nowMs) continue;
    }

    const startMs = liveContest ? liveContest.startMs : Number(r.start_ms);
    const contestName = liveContest ? liveContest.name : r.contest_name;
    const platform = liveContest ? liveContest.platform : r.platform;
    const targetUrl = liveContest
      ? `/contests/${contestToSlug(liveContest)}`
      : r.contest_url || "/reminders";

    for (const rawOffset of r.offsets ?? []) {
      if (!isValidOffset(rawOffset)) continue;

      // Never send once contest started >10m ago (covers both pre-start offsets and at_start)
      if (nowMs > startMs + MAX_POST_START_DISPATCH_MS) {
        continue;
      }

      const fireAtMs = startMs - REMINDER_OFFSET_MS[rawOffset];
      if (fireAtMs < nowMs - windowPastMs || fireAtMs > nowMs + windowFutureMs) {
        continue;
      }

      const dedupeKey = pushLogDedupeKey(r.user_id, r.contest_id, rawOffset);
      if (sentLogKeys.has(dedupeKey) || plannedKeys.has(dedupeKey)) {
        continue;
      }

      plannedKeys.add(dedupeKey);
      due.push({
        reminderId: r.id,
        userId: r.user_id,
        contestId: r.contest_id,
        contestName,
        platform,
        targetUrl,
        startMs,
        offsetKey: rawOffset,
        timezone: r.timezone || "Asia/Kolkata",
        dedupeKey,
      });
    }
  }

  return due;
}
