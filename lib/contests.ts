import { Contest, ContestSource, ContestStatus } from "@/app/types";
import { classifyContest } from "@/lib/contest-config";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const BIWEEK_MS = 2 * WEEK_MS;
export const DAY_MS = 24 * 60 * 60 * 1000;

export const FALLBACK_CODECHEF_STARTERS_ANCHOR = {
  number: 200,
  // Wed 20 Aug 2025 20:00 IST = Wed 20 Aug 2025 14:30:00 UTC
  startMs: Date.UTC(2025, 7, 20, 14, 30, 0),
};

export const FALLBACK_LEETCODE_WEEKLY_ANCHOR = {
  number: 490,
  // Sun 22 Feb 2026 08:00 IST = Sun 22 Feb 2026 02:30:00 UTC
  startMs: Date.UTC(2026, 1, 22, 2, 30, 0),
};

export const FALLBACK_LEETCODE_BIWEEKLY_ANCHOR = {
  number: 198,
  // Sat 19 Dec 2026 20:00 IST = Sat 19 Dec 2026 14:30:00 UTC (verified against live source)
  startMs: Date.UTC(2026, 11, 19, 14, 30, 0),
};

export const CODECHEF_STARTERS_DURATION_SEC = 3 * 3600;
export const LEETCODE_WEEKLY_DURATION_SEC = 90 * 60;
export const LEETCODE_BIWEEKLY_DURATION_SEC = 90 * 60;

export interface RawCodeforcesContest {
  id: number;
  name: string;
  phase: string;
  startTimeSeconds: number;
  durationSeconds: number;
}

export interface RawAggregatorContest {
  id: number;
  event: string;
  href: string;
  start: string;
  end: string;
  duration: number;
  resource: string | { name?: string };
  host?: string;
}

const PLATFORM_MAP: Record<string, string> = {
  "codeforces.com": "Codeforces",
  "codechef.com": "CodeChef",
  "leetcode.com": "LeetCode",
  "atcoder.jp": "AtCoder",
  "hackerrank.com": "HackerRank",
  "hackerearth.com": "HackerEarth",
  "topcoder.com": "TopCoder",
  "practice.geeksforgeeks.org": "GeeksforGeeks",
  "geeksforgeeks.org": "GeeksforGeeks",
};

export function normalizePlatform(resourceOrHost: string): string {
  const key = resourceOrHost.trim().toLowerCase();
  return PLATFORM_MAP[key] ?? resourceOrHost.trim();
}

export function parseUtcTimestampMs(raw: string): number {
  const normalized = raw.trim().replace(" ", "T");
  const withZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(normalized)
    ? normalized
    : `${normalized}Z`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? ms : 0;
}

export function computeStatus(startMs: number, endMs: number, nowMs: number): ContestStatus {
  if (nowMs >= endMs) return "ended";
  if (nowMs >= startMs) return "live";
  return "upcoming";
}

function extractSlugFromHref(href: string): string | null {
  try {
    const url = new URL(href);
    const parts = url.pathname.split("/").filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : null;
  } catch {
    return null;
  }
}

function hasNonRootPath(href: string): boolean {
  try {
    const parsed = new URL(href);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const clean = parsed.pathname.replace(/\/+$/, "");
    return clean.length > 0 && clean.toLowerCase() !== "/contests" && clean.toLowerCase() !== "/contest";
  } catch {
    return false;
  }
}

export function isVerifiedDirectUrl(platform: string, url: string): boolean {
  if (!url) return false;
  if (platform === "Codeforces") {
    return /^https:\/\/codeforces\.com\/contest\/\d+$/.test(url);
  }
  if (platform === "LeetCode") {
    return /^https:\/\/leetcode\.com\/contest\/(weekly|biweekly)-contest-\d+$/.test(url) ||
      /^https:\/\/leetcode\.com\/contest\/[A-Za-z0-9-]+$/.test(url);
  }
  if (platform === "CodeChef") {
    return /^https:\/\/www\.codechef\.com\/(?!contests$)[A-Za-z0-9_-]+$/.test(url);
  }
  if (platform === "AtCoder") {
    return /^https:\/\/atcoder\.jp\/contests\/[^/?#]+$/.test(url);
  }
  return hasNonRootPath(url);
}

/**
 * Resolves a verified direct contest URL and external ID.
 * Never falls back to a platform homepage or an unrelated internal aggregator ID:
 * if no verified direct URL exists, returns `url: ""` so UI displays "Link unavailable".
 */
function resolveDirectLinkAndId(
  platform: string,
  name: string,
  rawHref: string,
  fallbackId: string
): { externalId: string; url: string } {
  const href = rawHref.trim();

  if (platform === "Codeforces") {
    // Only extract explicit Codeforces contest numeric ID from href; never use aggregator row ID.
    const match = href.match(/codeforces\.com\/contests?\/(\d+)/i);
    if (match?.[1]) {
      return {
        externalId: match[1],
        url: `https://codeforces.com/contest/${match[1]}`,
      };
    }
    return {
      externalId: fallbackId,
      url: "",
    };
  }

  if (platform === "CodeChef") {
    const startersMatch = name.match(/\bstarters\s+(\d+)\b/i);
    if (startersMatch) {
      const code = `START${startersMatch[1]}`;
      return {
        externalId: code,
        url: `https://www.codechef.com/${code}`,
      };
    }
    // Aggregator CodeChef URLs may omit the slash: https://www.codechef.comDSAMONDAY032
    const codeMatch = href.match(/^https?:\/\/(?:www\.)?codechef\.com\/?([A-Za-z0-9_-]+)\/?$/i);
    const code = codeMatch?.[1];
    if (code && !["contests", "home", "practice"].includes(code.toLowerCase())) {
      return {
        externalId: code,
        url: `https://www.codechef.com/${code}`,
      };
    }
    return {
      externalId: fallbackId,
      url: "",
    };
  }

  if (platform === "LeetCode") {
    const biweeklyMatch = name.match(/\bbiweekly\s+contest\s+(\d+)\b/i);
    if (biweeklyMatch) {
      const slug = `biweekly-contest-${biweeklyMatch[1]}`;
      return {
        externalId: slug,
        url: `https://leetcode.com/contest/${slug}`,
      };
    }
    const weeklyMatch = name.match(/\bweekly\s+contest\s+(\d+)\b/i);
    if (weeklyMatch) {
      const slug = `weekly-contest-${weeklyMatch[1]}`;
      return {
        externalId: slug,
        url: `https://leetcode.com/contest/${slug}`,
      };
    }
    const directMatch = href.match(/leetcode\.com\/contest\/([^/?#]+)/i);
    if (directMatch?.[1]) {
      return {
        externalId: directMatch[1],
        url: `https://leetcode.com/contest/${directMatch[1]}`,
      };
    }
    return {
      externalId: fallbackId,
      url: "",
    };
  }

  if (platform === "AtCoder") {
    const match = href.match(/atcoder\.jp\/contests\/([^/?#]+)/i);
    if (match?.[1]) {
      return {
        externalId: match[1],
        url: `https://atcoder.jp/contests/${match[1]}`,
      };
    }
    return {
      externalId: fallbackId,
      url: "",
    };
  }

  const slug = extractSlugFromHref(href);
  return {
    externalId: slug ? `${slug}-${fallbackId}` : fallbackId,
    url: hasNonRootPath(href) ? href : "",
  };
}

export function normalizeCodeforcesContest(
  raw: RawCodeforcesContest,
  nowMs: number = Date.now()
): Contest {
  const startMs = raw.startTimeSeconds * 1000;
  const endMs = startMs + raw.durationSeconds * 1000;
  const validId = Number.isInteger(raw.id) && raw.id > 0;
  const externalId = validId ? String(raw.id) : `unknown-${raw.startTimeSeconds}`;
  const { kind } = classifyContest("Codeforces", raw.name, raw.durationSeconds);

  return {
    id: `Codeforces:${externalId}`,
    platform: "Codeforces",
    name: raw.name,
    url: validId ? `https://codeforces.com/contest/${externalId}` : "",
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec: raw.durationSeconds,
    status: computeStatus(startMs, endMs, nowMs),
    kind,
    confidence: "confirmed",
    source: "official",
  };
}

export function normalizeAggregatorContest(
  raw: RawAggregatorContest,
  nowMs: number = Date.now()
): Contest | null {
  const resourceStr =
    typeof raw.resource === "string"
      ? raw.resource
      : raw.resource?.name ?? raw.host ?? "";
  if (!resourceStr) return null;

  const platform = normalizePlatform(resourceStr);
  const startMs = parseUtcTimestampMs(raw.start);
  const endMs = parseUtcTimestampMs(raw.end);
  if (!startMs || !endMs || endMs <= startMs) return null;

  const durationSec = raw.duration > 0 ? raw.duration : Math.round((endMs - startMs) / 1000);
  const { externalId, url } = resolveDirectLinkAndId(
    platform,
    raw.event,
    raw.href,
    String(raw.id)
  );
  const { kind } = classifyContest(platform, raw.event, durationSec);

  return {
    id: `${platform}:${externalId}`,
    platform,
    name: raw.event,
    url,
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec,
    status: computeStatus(startMs, endMs, nowMs),
    kind,
    confidence: "confirmed",
    source: "aggregator",
  };
}

function findFirstActiveWeeklySlotUtcMs(
  nowMs: number,
  utcDay: number,
  utcHour: number,
  utcMinute: number,
  durationSec: number
): number {
  const ref = new Date(nowMs);
  const candidate = new Date(
    Date.UTC(
      ref.getUTCFullYear(),
      ref.getUTCMonth(),
      ref.getUTCDate(),
      utcHour,
      utcMinute,
      0,
      0
    )
  );
  const dayOffset = (utcDay - candidate.getUTCDay() + 7) % 7;
  candidate.setUTCDate(candidate.getUTCDate() + dayOffset);

  // If this week's slot is in the future but we might currently be inside the previous week's live window:
  const prevWeekStart = candidate.getTime() - WEEK_MS;
  if (prevWeekStart + durationSec * 1000 > nowMs) {
    return prevWeekStart;
  }

  // If candidate itself has already ended, move forward a week.
  if (candidate.getTime() + durationSec * 1000 <= nowMs) {
    candidate.setUTCDate(candidate.getUTCDate() + 7);
  }

  return candidate.getTime();
}

interface SeriesAnchor {
  number: number;
  startMs: number;
}

function findLatestSeriesAnchor(
  confirmed: Contest[],
  platform: string,
  regex: RegExp
): SeriesAnchor | null {
  let best: SeriesAnchor | null = null;
  for (const c of confirmed) {
    if (c.confidence !== "confirmed" || c.platform !== platform) continue;
    const match = c.name.match(regex);
    if (!match) continue;
    const num = Number.parseInt(match[1], 10);
    if (!Number.isFinite(num)) continue;
    if (!best || c.startMs > best.startMs) {
      best = { number: num, startMs: c.startMs };
    }
  }
  return best;
}

function hasConfirmedInSlot(
  confirmed: Contest[],
  platform: string,
  regex: RegExp,
  slotStartMs: number,
  expectedNum: number
): boolean {
  for (const c of confirmed) {
    if (c.confidence !== "confirmed" || c.platform !== platform) continue;
    const match = c.name.match(regex);
    if (!match) continue;
    const num = Number.parseInt(match[1], 10);
    if (num === expectedNum || Math.abs(c.startMs - slotStartMs) <= 3 * DAY_MS) {
      return true;
    }
  }
  return false;
}

/**
 * Generates estimated CodeChef Starters (Wed 20:00 IST / 14:30 UTC, 3h),
 * LeetCode Weekly (Sun 08:00 IST / 02:30 UTC, 1h30m), and LeetCode Biweekly
 * (every other Saturday 20:00 IST / 14:30 UTC, 1h30m) ONLY for upcoming slots
 * not already covered by confirmed data.
 */
export function generateEstimatedContests(
  confirmedContests: Contest[],
  nowMs: number = Date.now(),
  weeksAhead: number = 4
): Contest[] {
  const estimates: Contest[] = [];

  // 1. CodeChef Starters — Wednesday 20:00 IST (14:30 UTC), 3h
  const ccRegex = /\bstarters\s+(\d+)\b/i;
  const ccAnchor =
    findLatestSeriesAnchor(confirmedContests, "CodeChef", ccRegex) ??
    FALLBACK_CODECHEF_STARTERS_ANCHOR;
  const firstCcSlot = findFirstActiveWeeklySlotUtcMs(
    nowMs,
    3, // Wednesday UTC
    14,
    30,
    CODECHEF_STARTERS_DURATION_SEC
  );

  for (let i = 0; i < weeksAhead; i++) {
    const slotStartMs = firstCcSlot + i * WEEK_MS;
    const weekDiff = Math.round((slotStartMs - ccAnchor.startMs) / WEEK_MS);
    const num = ccAnchor.number + weekDiff;

    if (hasConfirmedInSlot(confirmedContests, "CodeChef", ccRegex, slotStartMs, num)) {
      continue;
    }

    const endMs = slotStartMs + CODECHEF_STARTERS_DURATION_SEC * 1000;
    estimates.push({
      id: `CodeChef:est-starters-${num}`,
      platform: "CodeChef",
      name: `CodeChef Starters ${num}`,
      url: "https://www.codechef.com/contests",
      startMs: slotStartMs,
      endMs,
      startTime: new Date(slotStartMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec: CODECHEF_STARTERS_DURATION_SEC,
      status: computeStatus(startMsForStatus(slotStartMs), endMs, nowMs),
      kind: "rated",
      confidence: "estimated",
      source: "estimated",
    });
  }

  // 2. LeetCode Weekly — Sunday 08:00 IST (02:30 UTC), 1h30
  const lcRegex = /^(?!.*biweekly).*\bweekly\s+contest\s+(\d+)\b/i;
  const lcAnchor =
    findLatestSeriesAnchor(confirmedContests, "LeetCode", lcRegex) ??
    FALLBACK_LEETCODE_WEEKLY_ANCHOR;
  const firstLcSlot = findFirstActiveWeeklySlotUtcMs(
    nowMs,
    0, // Sunday UTC
    2,
    30,
    LEETCODE_WEEKLY_DURATION_SEC
  );

  for (let i = 0; i < weeksAhead; i++) {
    const slotStartMs = firstLcSlot + i * WEEK_MS;
    const weekDiff = Math.round((slotStartMs - lcAnchor.startMs) / WEEK_MS);
    const num = lcAnchor.number + weekDiff;

    if (hasConfirmedInSlot(confirmedContests, "LeetCode", lcRegex, slotStartMs, num)) {
      continue;
    }

    const endMs = slotStartMs + LEETCODE_WEEKLY_DURATION_SEC * 1000;
    estimates.push({
      id: `LeetCode:est-weekly-${num}`,
      platform: "LeetCode",
      name: `Weekly Contest ${num}`,
      url: "https://leetcode.com/contest/",
      startMs: slotStartMs,
      endMs,
      startTime: new Date(slotStartMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec: LEETCODE_WEEKLY_DURATION_SEC,
      status: computeStatus(slotStartMs, endMs, nowMs),
      kind: "rated",
      confidence: "estimated",
      source: "estimated",
    });
  }

  // 3. LeetCode Biweekly — every other Saturday 20:00 IST (14:30 UTC), 1h30
  const lcBwRegex = /\bbiweekly\s+contest\s+(\d+)\b/i;
  const lcBwAnchor =
    findLatestSeriesAnchor(confirmedContests, "LeetCode", lcBwRegex) ??
    FALLBACK_LEETCODE_BIWEEKLY_ANCHOR;
  const durationBwMs = LEETCODE_BIWEEKLY_DURATION_SEC * 1000;
  let bwSlot =
    lcBwAnchor.startMs + Math.floor((nowMs - lcBwAnchor.startMs) / BIWEEK_MS) * BIWEEK_MS;
  while (bwSlot + durationBwMs <= nowMs) {
    bwSlot += BIWEEK_MS;
  }

  const horizonEndMs = nowMs + weeksAhead * WEEK_MS;
  for (let slotStartMs = bwSlot; slotStartMs <= horizonEndMs; slotStartMs += BIWEEK_MS) {
    const biweekDiff = Math.round((slotStartMs - lcBwAnchor.startMs) / BIWEEK_MS);
    const num = lcBwAnchor.number + biweekDiff;

    if (hasConfirmedInSlot(confirmedContests, "LeetCode", lcBwRegex, slotStartMs, num)) {
      continue;
    }

    const endMs = slotStartMs + durationBwMs;
    estimates.push({
      id: `LeetCode:est-biweekly-${num}`,
      platform: "LeetCode",
      name: `Biweekly Contest ${num}`,
      url: "https://leetcode.com/contest/",
      startMs: slotStartMs,
      endMs,
      startTime: new Date(slotStartMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      durationSec: LEETCODE_BIWEEKLY_DURATION_SEC,
      status: computeStatus(slotStartMs, endMs, nowMs),
      kind: "rated",
      confidence: "estimated",
      source: "estimated",
    });
  }

  return estimates;
}

function startMsForStatus(ms: number): number {
  return ms;
}

function normalizeNameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[#()[\]:,.-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

export function areNamesNearIdentical(a: string, b: string): boolean {
  const normA = normalizeNameTokens(a).join(" ");
  const normB = normalizeNameTokens(b).join(" ");
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (
    Math.min(normA.length, normB.length) >= 10 &&
    (normA.includes(normB) || normB.includes(normA))
  ) {
    return true;
  }

  const tokensA = new Set(normA.split(" "));
  const tokensB = new Set(normB.split(" "));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 && intersection / union >= 0.75;
}

function sourcePriority(c: Contest): number {
  const confScore = c.confidence === "confirmed" ? 10 : 0;
  const sourceOrder: Record<ContestSource, number> = {
    official: 3,
    aggregator: 2,
    estimated: 1,
  };
  return confScore + (sourceOrder[c.source] ?? 0);
}

export interface ScheduleSnapshotEntry {
  startMs: number;
  rescheduled?: boolean;
}

/**
 * Deduplicates across sources, detects rescheduled contests across refreshes,
 * drops ended contests, keeps live ones until endMs, and sorts by startMs.
 */
export function mergeAndDedupeContests(
  contests: Contest[],
  prevSnapshot: Map<string, ScheduleSnapshotEntry> = new Map(),
  nowMs: number = Date.now()
): Contest[] {
  const prioritized = [...contests]
    .filter((c) => c.endMs > nowMs)
    .sort((a, b) => sourcePriority(b) - sourcePriority(a));

  const kept: Contest[] = [];
  const seenIds = new Set<string>();

  for (const c of prioritized) {
    if (seenIds.has(c.id)) continue;

    const fuzzyDup = kept.some(
      (existing) =>
        existing.platform === c.platform &&
        Math.abs(existing.startMs - c.startMs) <= 5 * 60 * 1000 &&
        areNamesNearIdentical(existing.name, c.name)
    );
    if (fuzzyDup) continue;

    seenIds.add(c.id);

    const prev = prevSnapshot.get(c.id);
    const hasStartChanged = prev !== undefined && prev.startMs !== c.startMs;
    const isRescheduled = hasStartChanged || Boolean(prev?.rescheduled) || Boolean(c.rescheduled);

    kept.push({
      ...c,
      status: computeStatus(c.startMs, c.endMs, nowMs),
      ...(isRescheduled ? { rescheduled: true } : {}),
    });
  }

  return kept.sort((a, b) => {
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (a.platform !== b.platform) return a.platform.localeCompare(b.platform);
    return a.id.localeCompare(b.id);
  });
}
