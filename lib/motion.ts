import type { Contest } from "@/app/types";

export const SPRINGS = {
  snappy: { type: "spring" as const, stiffness: 460, damping: 34, mass: 0.75 },
  soft: { type: "spring" as const, stiffness: 260, damping: 28, mass: 0.9 },
  heavy: { type: "spring" as const, stiffness: 180, damping: 16, mass: 1.25 },
} as const;

export const DURATIONS = {
  micro: 0.14,
  standard: 0.24,
  morph: 0.38,
  reveal: 0.48,
} as const;

export const EASINGS = {
  easeOutExpo: [0.16, 1, 0.3, 1] as const,
  easeInOutQuint: [0.83, 0, 0.17, 1] as const,
} as const;

const ONE_MIN_MS = 60_000;
const TEN_MIN_MS = 10 * ONE_MIN_MS;
const ONE_HOUR_MS = 60 * ONE_MIN_MS;
const SIX_HOURS_MS = 6 * ONE_HOUR_MS;

/**
 * Computes normalized atmospheric --tension in [0, 1] driven by time to the
 * next contest the user cares about (live, reminded, or nearest short contest).
 * - Far away (> 6h): 0 (virtually static)
 * - 1h..6h: 0.08..0.25
 * - 10m..1h: 0.25..0.70 (slow pulse rings)
 * - < 10m: 0.70..0.98 (tighter cadence)
 * - Live: 1.0 (steady glow)
 */
export function computeTension(
  contests: Pick<Contest, "id" | "startMs" | "endMs" | "kind" | "durationSec">[],
  nowMs: number | null,
  preferredIds?: ReadonlySet<string>
): number {
  if (nowMs === null || contests.length === 0) return 0;

  const relevant = contests.filter(
    (c) => c.kind !== "long" && c.durationSec <= 48 * 3600
  );
  const pool = relevant.length > 0 ? relevant : contests;

  // Prefer reminded contests if any are active/upcoming
  const prioritized =
    preferredIds && preferredIds.size > 0
      ? pool.filter((c) => preferredIds.has(c.id))
      : [];
  const candidates = prioritized.length > 0 ? prioritized : pool;

  // Live contest -> steady max tension
  for (const c of candidates) {
    if (nowMs >= c.startMs && nowMs < c.endMs) {
      return 1;
    }
  }

  let soonestDiff = Infinity;
  for (const c of candidates) {
    const diff = c.startMs - nowMs;
    if (diff > 0 && diff < soonestDiff) {
      soonestDiff = diff;
    }
  }

  if (!Number.isFinite(soonestDiff) || soonestDiff > SIX_HOURS_MS) {
    return 0;
  }
  if (soonestDiff <= TEN_MIN_MS) {
    const t = 1 - soonestDiff / TEN_MIN_MS;
    return Number((0.7 + 0.28 * t).toFixed(3));
  }
  if (soonestDiff <= ONE_HOUR_MS) {
    const t = 1 - (soonestDiff - TEN_MIN_MS) / (ONE_HOUR_MS - TEN_MIN_MS);
    return Number((0.25 + 0.45 * t).toFixed(3));
  }

  const t = 1 - (soonestDiff - ONE_HOUR_MS) / (SIX_HOURS_MS - ONE_HOUR_MS);
  return Number((0.08 + 0.17 * t).toFixed(3));
}
