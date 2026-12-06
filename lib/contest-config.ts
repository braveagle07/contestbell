import { ContestKind } from "@/app/types";

export type ContestImportance = "major" | "normal" | "minor";

export const LONG_CONTEST_THRESHOLD_SEC = 48 * 3600;

/**
 * Platform tie-break weights for hero priority ranking.
 * Higher weight wins when two contests fall in the same priority tier.
 */
export const PLATFORM_WEIGHTS: Record<string, number> = {
  Codeforces: 100,
  LeetCode: 90,
  CodeChef: 85,
  AtCoder: 80,
  GeeksforGeeks: 50,
  HackerRank: 45,
  HackerEarth: 40,
  TopCoder: 35,
};

export function getPlatformWeight(platform: string): number {
  return PLATFORM_WEIGHTS[platform] ?? 10;
}

export interface ContestPatternRule {
  pattern: RegExp;
  platforms?: string[];
  kind: ContestKind;
  importance: ContestImportance;
  label?: string;
}

/**
 * Single source of truth for classifying contest kind and hero importance
 * from contest names across platforms.
 * Rules are evaluated in order; first match determines base kind & importance.
 */
export const CONTEST_PATTERN_RULES: ContestPatternRule[] = [
  // Non-hero / special / practice / marathon series
  {
    pattern: /\bgym\b|\bpractice\b/i,
    kind: "unrated",
    importance: "minor",
  },
  {
    pattern: /\bkotlin\s*heroes\b/i,
    platforms: ["Codeforces"],
    kind: "unrated",
    importance: "minor",
    label: "Kotlin Heroes",
  },
  {
    pattern: /\bicpc\b.*\bchallenge\b|\bonline\s*challenge\b|\bhuawei\b|\bmarathon\b|\bhackathon\b/i,
    kind: "long",
    importance: "minor",
  },
  {
    pattern: /\bapril\s*fools\b/i,
    kind: "unrated",
    importance: "minor",
  },

  // Codeforces major rated series
  {
    pattern: /\bdiv\.?\s*1\s*\+\s*div\.?\s*2\b|\bdiv\.?\s*1\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Div 1",
  },
  {
    pattern: /\beducational\s*codeforces\s*round\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Educational",
  },
  {
    pattern: /\bcodeforces\s*global\s*round\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Global Round",
  },
  {
    pattern: /\bdiv\.?\s*2\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Div 2",
  },
  {
    pattern: /\bdiv\.?\s*3\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Div 3",
  },
  {
    pattern: /\bdiv\.?\s*4\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
    label: "Div 4",
  },
  {
    pattern: /\b(hello|goodbye)\s*20\d{2}\b|\bpinely\b|\bharbour\b|\bton\s*round\b|\bethflow\b|\btechnocup\b/i,
    platforms: ["Codeforces"],
    kind: "rated",
    importance: "major",
  },

  // CodeChef major rated series
  {
    pattern: /\bstarters\b/i,
    platforms: ["CodeChef"],
    kind: "rated",
    importance: "major",
    label: "Starters",
  },

  // LeetCode major rated series
  {
    pattern: /\bbiweekly\s*contest\b/i,
    platforms: ["LeetCode"],
    kind: "rated",
    importance: "major",
    label: "Biweekly",
  },
  {
    pattern: /\bweekly\s*contest\b/i,
    platforms: ["LeetCode"],
    kind: "rated",
    importance: "major",
    label: "Weekly",
  },

  // AtCoder major rated series
  {
    pattern: /\batcoder\s*beginner\s*contest\b/i,
    platforms: ["AtCoder"],
    kind: "rated",
    importance: "major",
    label: "ABC",
  },
  {
    pattern: /\batcoder\s*regular\s*contest\b/i,
    platforms: ["AtCoder"],
    kind: "rated",
    importance: "major",
    label: "ARC",
  },
  {
    pattern: /\batcoder\s*grand\s*contest\b/i,
    platforms: ["AtCoder"],
    kind: "rated",
    importance: "major",
    label: "AGC",
  },
  {
    pattern: /\bheuristic\s*contest\b/i,
    platforms: ["AtCoder"],
    kind: "rated",
    importance: "normal",
    label: "AHC",
  },

  // Explicit unrated / rated markers on any platform
  {
    pattern: /\bunrated\b/i,
    kind: "unrated",
    importance: "normal",
  },
  {
    pattern: /\brated\b/i,
    kind: "rated",
    importance: "normal",
  },
];

export interface ContestClassification {
  kind: ContestKind;
  importance: ContestImportance;
  label?: string;
}

export function classifyContest(
  platform: string,
  name: string,
  durationSec: number
): ContestClassification {
  let matched: ContestPatternRule | undefined;

  for (const rule of CONTEST_PATTERN_RULES) {
    if (rule.platforms && !rule.platforms.includes(platform)) continue;
    if (rule.pattern.test(name)) {
      matched = rule;
      break;
    }
  }

  let kind: ContestKind = matched?.kind ?? "other";
  const importance: ContestImportance = matched?.importance ?? "normal";

  if (durationSec > LONG_CONTEST_THRESHOLD_SEC) {
    kind = "long";
  }

  return {
    kind,
    importance,
    label: matched?.label,
  };
}
