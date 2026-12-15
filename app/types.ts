export type ContestStatus = "live" | "upcoming" | "ended";
export type ContestKind = "rated" | "unrated" | "long" | "other";
export type ContestConfidence = "confirmed" | "estimated";
export type ContestSource = "official" | "aggregator" | "estimated";

export interface Contest {
  /** Stable identifier: `${platform}:${externalId}` */
  id: string;
  platform: string;
  name: string;
  url: string;
  /** UTC epoch milliseconds */
  startMs: number;
  /** UTC epoch milliseconds */
  endMs: number;
  /** ISO 8601 UTC */
  startTime: string;
  /** ISO 8601 UTC */
  endTime: string;
  durationSec: number;
  status: ContestStatus;
  kind: ContestKind;
  confidence: ContestConfidence;
  /** Generic source label — never exposes internal provider names */
  source: ContestSource;
  rescheduled?: boolean;
}

export type Platform =
  | "Codeforces"
  | "CodeChef"
  | "LeetCode"
  | "AtCoder"
  | "HackerRank"
  | "HackerEarth"
  | "TopCoder"
  | "GeeksforGeeks"
  | "Other";

export type ContestSection =
  | "live"
  | "today"
  | "tomorrow"
  | "this-week"
  | "later"
  | "long-running";

export type SourceHealthStatus = "ok" | "stale" | "failing";

export interface SourceHealthSnapshot {
  status: SourceHealthStatus;
  lastSuccessAt: string | null;
  contestCount: number;
}

export interface ApiResponse {
  contests: Contest[];
  /** UTC epoch milliseconds from the server for clock-offset calibration */
  serverTime: number;
  cachedAt: string;
  status: {
    /** Generic status — no provider names */
    primary: "ok" | "error" | "no-data";
    supplemental: "ok" | "error" | "unavailable";
  };
  sourceHealth?: {
    primary: SourceHealthSnapshot;
    supplemental: SourceHealthSnapshot;
  };
}
