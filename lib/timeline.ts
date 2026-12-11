import type { Contest } from "@/app/types";
import { normalizeTimezone } from "@/lib/utils";

export type TimelineZoom = "24h" | "7d" | "30d";

export const PLATFORM_COLORS: Record<string, string> = {
  Codeforces: "#7C5CFF",
  CodeChef: "#E08E45",
  LeetCode: "#FFA116",
  AtCoder: "#60A5FA",
  HackerRank: "#34D399",
  HackerEarth: "#A78BFA",
  TopCoder: "#F472B6",
  GeeksforGeeks: "#2F8D46",
  "Cups.online": "#38BDF8",
};

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
    };
  }
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addMonthsToDateKey(dateKey: string, deltaMonths: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const targetMonthStart = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  const maxDay = new Date(
    Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, maxDay);
  return formatDateKey(
    targetMonthStart.getUTCFullYear(),
    targetMonthStart.getUTCMonth() + 1,
    clampedDay
  );
}

export function stepSelectedDate(
  dateKey: string,
  zoom: TimelineZoom,
  direction: -1 | 1
): string {
  if (zoom === "24h") return addDaysToDateKey(dateKey, direction);
  if (zoom === "7d") return addDaysToDateKey(dateKey, direction * 7);
  return addMonthsToDateKey(dateKey, direction);
}

export function getDatePartsInTz(
  epochMs: number,
  tz: string
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const zone = normalizeTimezone(tz);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(new Date(epochMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") % 24,
    minute: get("minute"),
    second: get("second"),
  };
}

/**
 * Converts a YYYY-MM-DD local midnight (00:00:00) in `tz` into exact UTC epoch milliseconds.
 * Iterative convergence guarantees accuracy across DST spring-forward and fall-back boundaries.
 */
export function tzLocalMidnightToUtcMs(dateKey: string, tz: string): number {
  const { year, month, day } = parseDateKey(dateKey);
  const targetWallMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  let guess = targetWallMs;

  for (let i = 0; i < 4; i++) {
    const p = getDatePartsInTz(guess, tz);
    const actualWallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = actualWallMs - targetWallMs;
    if (diff === 0) break;
    guess -= diff;
  }
  return guess;
}

export function getTimelineRange(
  selectedDate: string,
  zoom: TimelineZoom,
  tz: string
): { startMs: number; endMs: number; startDateKey: string; endDateKey: string } {
  if (zoom === "24h") {
    const startDateKey = selectedDate;
    const endDateKey = addDaysToDateKey(selectedDate, 1);
    return {
      startDateKey,
      endDateKey,
      startMs: tzLocalMidnightToUtcMs(startDateKey, tz),
      endMs: tzLocalMidnightToUtcMs(endDateKey, tz),
    };
  }

  if (zoom === "7d") {
    const startDateKey = selectedDate;
    const endDateKey = addDaysToDateKey(selectedDate, 7);
    return {
      startDateKey,
      endDateKey,
      startMs: tzLocalMidnightToUtcMs(startDateKey, tz),
      endMs: tzLocalMidnightToUtcMs(endDateKey, tz),
    };
  }

  // 30d: starts on the Sunday of selectedDate's week
  const { year, month, day } = parseDateKey(selectedDate);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const startDateKey = addDaysToDateKey(selectedDate, -dow);
  const endDateKey = addDaysToDateKey(startDateKey, 30);
  return {
    startDateKey,
    endDateKey,
    startMs: tzLocalMidnightToUtcMs(startDateKey, tz),
    endMs: tzLocalMidnightToUtcMs(endDateKey, tz),
  };
}

export interface PositionedPill {
  contest: Contest;
  leftPx: number;
  widthPx: number;
  subRow: number;
}

/**
 * Packs pills into non-overlapping horizontal sub-rows within a platform lane.
 */
export function packLaneSubRows(
  items: { contest: Contest; leftPx: number; widthPx: number }[]
): { placed: PositionedPill[]; rowCount: number } {
  if (items.length === 0) return { placed: [], rowCount: 1 };

  const sorted = [...items].sort((a, b) =>
    a.leftPx !== b.leftPx ? a.leftPx - b.leftPx : a.contest.startMs - b.contest.startMs
  );
  const rowEnds: number[] = [];
  const placed: PositionedPill[] = [];

  for (const item of sorted) {
    let assignedRow = -1;
    for (let r = 0; r < rowEnds.length; r++) {
      if (rowEnds[r] + 6 <= item.leftPx) {
        assignedRow = r;
        break;
      }
    }
    if (assignedRow === -1) {
      assignedRow = rowEnds.length;
      rowEnds.push(item.leftPx + item.widthPx);
    } else {
      rowEnds[assignedRow] = item.leftPx + item.widthPx;
    }
    placed.push({ ...item, subRow: assignedRow });
  }

  return { placed, rowCount: Math.max(1, rowEnds.length) };
}
