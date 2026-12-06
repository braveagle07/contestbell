/**
 * Central platform registry — single source of truth.
 * Maps every platform name to its exact logo filename under /public/logos/platforms/.
 * null = no file present → use monogram fallback.
 *
 * BUILD CHECK: scripts/check-logos.ts verifies every non-null path exists at build time.
 */

export interface PlatformMeta {
  /** Display name */
  name: string;
  /** Path under /public (null = monogram fallback) */
  logo: string | null;
  /** 2-char monogram for fallback */
  monogram: string;
  /** Muted bg colour for monogram tile */
  monoBg: string;
  /** Platform home URL */
  url: string;
}

export const PLATFORMS: Record<string, PlatformMeta> = {
  Codeforces: {
    name: "Codeforces",
    logo: "/logos/platforms/codeforces.png",
    monogram: "CF",
    monoBg: "rgba(255,100,100,0.12)",
    url: "https://codeforces.com",
  },
  CodeChef: {
    name: "CodeChef",
    logo: "/logos/platforms/codechef.png",
    monogram: "CC",
    monoBg: "rgba(139,96,60,0.15)",
    url: "https://www.codechef.com",
  },
  LeetCode: {
    name: "LeetCode",
    logo: "/logos/platforms/leetcode.png",
    monogram: "LC",
    monoBg: "rgba(255,180,60,0.12)",
    url: "https://leetcode.com",
  },
  AtCoder: {
    name: "AtCoder",
    logo: "/logos/platforms/atcoder.png",
    monogram: "AC",
    monoBg: "rgba(80,160,220,0.12)",
    url: "https://atcoder.jp",
  },
  HackerRank: {
    name: "HackerRank",
    logo: null,
    monogram: "HR",
    monoBg: "rgba(0,200,115,0.12)",
    url: "https://www.hackerrank.com",
  },
  HackerEarth: {
    name: "HackerEarth",
    logo: null,
    monogram: "HE",
    monoBg: "rgba(50,130,210,0.12)",
    url: "https://www.hackerearth.com",
  },
  TopCoder: {
    name: "TopCoder",
    logo: null,
    monogram: "TC",
    monoBg: "rgba(220,60,60,0.12)",
    url: "https://www.topcoder.com",
  },
  GeeksforGeeks: {
    name: "GeeksforGeeks",
    logo: "/logos/platforms/geeksforgeeks.png",
    monogram: "GG",
    monoBg: "rgba(0,160,80,0.12)",
    url: "https://practice.geeksforgeeks.org",
  },
} as const;

export const ALL_PLATFORMS = Object.keys(PLATFORMS) as (keyof typeof PLATFORMS)[];

/** Resolve logo src for a platform name (null = use monogram) */
export function getPlatformLogo(platformName: string): string | null {
  return PLATFORMS[platformName]?.logo ?? null;
}

/** Get monogram text for a platform */
export function getPlatformMonogram(platformName: string): string {
  return PLATFORMS[platformName]?.monogram ?? platformName.slice(0, 2).toUpperCase();
}

/** Get monogram background for a platform */
export function getPlatformMonoBg(platformName: string): string {
  return PLATFORMS[platformName]?.monoBg ?? "rgba(255,255,255,0.06)";
}

// Legacy re-exports (for compatibility with existing code that imports from lib/utils)
export const PLATFORM_LOGO: Record<string, string | null> = Object.fromEntries(
  ALL_PLATFORMS.map((p) => [p, PLATFORMS[p].logo])
);

export const PLATFORM_MONOGRAM: Record<string, string> = Object.fromEntries(
  ALL_PLATFORMS.map((p) => [p, PLATFORMS[p].monogram])
);

export const PLATFORM_MONO_BG: Record<string, string> = Object.fromEntries(
  ALL_PLATFORMS.map((p) => [p, PLATFORMS[p].monoBg])
);
