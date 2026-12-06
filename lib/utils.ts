import { Contest, ContestSection } from "@/app/types";
import { LONG_CONTEST_THRESHOLD_SEC } from "@/lib/contest-config";
import {
  PLATFORM_LOGO,
  PLATFORM_MONOGRAM,
  PLATFORM_MONO_BG,
  ALL_PLATFORMS,
} from "@/lib/platforms";

// Re-export for backward compat
export { PLATFORM_LOGO, PLATFORM_MONOGRAM, PLATFORM_MONO_BG, ALL_PLATFORMS };

// ─── Timezone helpers ─────────────────────────────────────────────────────────

const TZ_ALIASES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
};

export function normalizeTimezone(tz: string): string {
  return TZ_ALIASES[tz] ?? tz;
}

/** Detect the visitor's IANA timezone. Never throws. */
export function detectTimezone(): string {
  try {
    const raw = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
    return normalizeTimezone(raw);
  } catch {
    return "Asia/Kolkata";
  }
}

function formatGmtOffset(tz: string, date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
    }).formatToParts(date);
    const val = parts.find((p) => p.type === "timeZoneName")?.value;
    if (val) {
      // Strip trailing ":00" if whole hour, e.g. "GMT+09:00" -> "GMT+9", "GMT-03:00" -> "GMT-3"
      const m = val.match(/^GMT([+-])0?(\d+):00$/);
      if (m) return `GMT${m[1]}${m[2]}`;
      const mHalf = val.match(/^GMT([+-])0?(\d+:\d{2})$/);
      if (mHalf) return `GMT${mHalf[1]}${mHalf[2]}`;
      if (val === "GMT") return "GMT+0";
      return val;
    }
  } catch {
    // ignore
  }
  return tz;
}

/**
 * Returns the short zone label shown beside times and in the footer:
 * - Asia/Kolkata -> "IST" (never "GMT+5:30" or "Calcutta")
 * - Other zones -> Intl short name when it is a real abbreviation (e.g. "UTC", "PST", "PDT"), else "GMT+x"
 */
export function getZoneAbbr(tz: string, date: Date = new Date()): string {
  const zone = normalizeTimezone(tz);
  if (zone === "Asia/Kolkata") return "IST";

  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "short",
    });
    const parts = fmt.formatToParts(date);
    const shortName = parts.find((p) => p.type === "timeZoneName")?.value;
    if (shortName) {
      if (/^[A-Z]{2,5}$/.test(shortName)) {
        return shortName;
      }
      if (/^GMT[+-]\d+(?::\d{2})?$/.test(shortName)) {
        return shortName;
      }
    }
    return formatGmtOffset(zone, date);
  } catch {
    return zone;
  }
}

/** Get a date's YYYY-MM-DD string in the given timezone */
export function getDateStringInTz(date: Date, tz: string): string {
  const zone = normalizeTimezone(tz);
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: zone,
    });
    return fmt.format(date);
  } catch {
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
    const ist = new Date(date.getTime() + IST_OFFSET_MS);
    return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
  }
}

// ─── Legacy IST helpers (kept for compat) ────────────────────────────────────
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function toIST(date: Date): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function getISTDateString(date: Date): string {
  return getDateStringInTz(date, "Asia/Kolkata");
}

// ─── Contest categorization ───────────────────────────────────────────────────
export function categorizeContest(
  contest: Contest,
  tz = "Asia/Kolkata",
  nowMs: number = Date.now()
): ContestSection {
  if (contest.kind === "long" || contest.durationSec > LONG_CONTEST_THRESHOLD_SEC) {
    return "long-running";
  }

  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);

  if (nowMs >= startMs && nowMs < endMs) return "live";

  const now = new Date(nowMs);
  const start = new Date(startMs);
  const todayStr = getDateStringInTz(now, tz);
  const tomorrowStr = getDateStringInTz(new Date(nowMs + 86400000), tz);
  const startStr = getDateStringInTz(start, tz);

  if (startStr === todayStr) return "today";
  if (startStr === tomorrowStr) return "tomorrow";

  if (startMs < nowMs + 7 * 86400000) return "this-week";

  return "later";
}

export function isStartingSoon(contest: Contest, nowMs: number = Date.now()): boolean {
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const diff = startMs - nowMs;
  return diff > 0 && diff < 3 * 3600 * 1000;
}

export function isAlertZone(contest: Contest, nowMs: number = Date.now()): boolean {
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const diff = startMs - nowMs;
  return diff > 0 && diff < 15 * 60 * 1000;
}

/**
 * Formats a duration in seconds:
 * - under 1h: "45m"
 * - 1h to <24h: "1h 30m" / "2h"
 * - >= 24h: "14d" / "2d 12h" (never "336h")
 */
export function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return "—";
  if (sec < 60) return `${Math.round(sec)}s`;

  if (sec >= 86400) {
    const days = Math.floor(sec / 86400);
    const remHours = Math.floor((sec % 86400) / 3600);
    const remMins = Math.floor((sec % 3600) / 60);
    if (remHours === 0 && remMins === 0) return `${days}d`;
    if (remHours > 0 && remMins === 0) return `${days}d ${remHours}h`;
    if (remHours === 0) return `${days}d ${remMins}m`;
    return `${days}d ${remHours}h ${remMins}m`;
  }

  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export interface Countdown {
  days: number;
  hours: number;
  mins: number;
  secs: number;
  text: string;
  isUrgent: boolean;
  isOver: boolean;
}

const FORTY_EIGHT_HOURS_MS = 48 * 3600 * 1000;
const ONE_HOUR_MS = 3600 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;

/**
 * Computes countdown relative to `nowMs`:
 * - <= 0: "Live", isOver: true
 * - < 1h: "MM:SS" (urgent if < 10 min)
 * - 1h to 48h (inclusive): "Xh Ym Zs"
 * - > 48h: "Xd Yh"
 */
export function computeCountdown(targetMs: number, nowMs: number = Date.now()): Countdown {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, mins: 0, secs: 0, text: "Live", isUrgent: false, isOver: true };
  }

  const totalSec = diff < 1000 ? 1 : Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const totalHours = Math.floor(totalSec / 3600);
  const remHours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const isUrgent = diff < TEN_MIN_MS;

  let text: string;
  if (diff > FORTY_EIGHT_HOURS_MS) {
    text = `${days}d ${remHours}h`;
  } else if (diff >= ONE_HOUR_MS) {
    text = `${totalHours}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  } else {
    text = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return { days, hours: remHours, mins, secs, text, isUrgent, isOver: false };
}

/** Format a full timestamp (date + time + zone abbr) in the given IANA timezone */
export function formatDisplayTime(isoOrMs: string | number, tz: string): string {
  const date = new Date(isoOrMs);
  const zone = normalizeTimezone(tz);
  try {
    const opts: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: zone,
    };
    const s = new Intl.DateTimeFormat("en-GB", opts).format(date);
    return `${s} ${getZoneAbbr(zone, date)}`;
  } catch {
    return date.toLocaleString();
  }
}

/** Format time-only with zone abbr */
export function formatTimeOnly(isoOrMs: string | number, tz: string): string {
  const date = new Date(isoOrMs);
  const zone = normalizeTimezone(tz);
  try {
    const opts: Intl.DateTimeFormatOptions = {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: zone,
    };
    const t = new Intl.DateTimeFormat("en-GB", opts).format(date);
    return `${t} ${getZoneAbbr(zone, date)}`;
  } catch {
    return date.toLocaleTimeString();
  }
}

/** Format date-only (weekday, month day) */
export function formatDateOnly(isoOrMs: string | number, tz: string): string {
  const date = new Date(isoOrMs);
  const zone = normalizeTimezone(tz);
  try {
    const opts: Intl.DateTimeFormatOptions = {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: zone,
    };
    return new Intl.DateTimeFormat("en-GB", opts).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

// ─── Calendar / ICS ──────────────────────────────────────────────────────────
export function googleCalendarUrl(contest: Contest): string {
  const start = new Date(contest.startMs ?? contest.startTime);
  const end = new Date(contest.endMs ?? contest.endTime);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: contest.name,
    dates: `${fmt(start)}/${fmt(end)}`,
    details: `Platform: ${contest.platform}\nLink: ${contest.url}`,
    location: contest.url,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function generateICS(contest: Contest): string {
  const start = new Date(contest.startMs ?? contest.startTime);
  const end = new Date(contest.endMs ?? contest.endTime);
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestBell//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${contest.id}@contestbell`,
    `DTSTAMP:${fmt(now)}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${contest.name}`,
    `DESCRIPTION:Platform: ${contest.platform}\\nLink: ${contest.url}`,
    `URL:${contest.url}`,
    `LOCATION:${contest.url}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:Tomorrow: ${contest.name}`,
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:Starting soon: ${contest.name}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

export function downloadICS(contest: Contest): void {
  const blob = new Blob([generateICS(contest)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${contest.platform}-${contest.name.slice(0, 40).replace(/[^a-zA-Z0-9]/g, "-")}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── Tab title countdown helper ───────────────────────────────────────────────
export function countdownToTabTitle(ms: number): string {
  if (ms <= 0) return "";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ─── Favicon helpers ─────────────────────────────────────────────────────────
let _originalFavicon: string | null = null;

export function setRedDotFavicon(): void {
  if (typeof document === "undefined") return;
  const existing = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!_originalFavicon && existing) {
    _originalFavicon = existing.href;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <text y="24" font-size="24">🔔</text>
    <circle cx="26" cy="6" r="7" fill="#ef4444"/>
  </svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  setFaviconHref(url);
}

export function restoreFavicon(): void {
  if (_originalFavicon) setFaviconHref(_originalFavicon);
}

function setFaviconHref(href: string): void {
  let el = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!el) {
    el = document.createElement("link");
    el.rel = "icon";
    document.head.appendChild(el);
  }
  el.href = href;
}

// ─── Attendance helpers ───────────────────────────────────────────────────────
const ATTENDANCE_KEY = "cb-attendance";

export interface AttendanceRecord {
  going: string[];
  attended: string[];
}

export function loadAttendance(): AttendanceRecord {
  try {
    const s = localStorage.getItem(ATTENDANCE_KEY);
    if (s) return JSON.parse(s) as AttendanceRecord;
  } catch {}
  return { going: [], attended: [] };
}

export function saveAttendance(rec: AttendanceRecord): void {
  try {
    localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(rec));
  } catch {}
}

export function toggleGoing(contestId: string): AttendanceRecord {
  const rec = loadAttendance();
  if (rec.going.includes(contestId)) {
    rec.going = rec.going.filter((id) => id !== contestId);
  } else {
    rec.going = [...rec.going, contestId];
  }
  saveAttendance(rec);
  return rec;
}

export function markAttended(contestId: string): AttendanceRecord {
  const rec = loadAttendance();
  if (!rec.attended.includes(contestId)) {
    rec.attended = [...rec.attended, contestId];
  }
  saveAttendance(rec);
  return rec;
}

export function computeStreak(attended: string[], allContestIds: string[]): number {
  if (!attended.length) return 0;
  const set = new Set(attended);
  let streak = 0;
  for (let i = allContestIds.length - 1; i >= 0; i--) {
    if (set.has(allContestIds[i])) streak++;
    else if (streak > 0) break;
  }
  return streak;
}
