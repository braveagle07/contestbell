/**
 * Verifies every confirmed contest URL matches its platform pattern and resolves cleanly.
 * - 2xx/3xx: pass
 * - 403/429/503 (WAF/bot protection): reported separately as "unverified (blocked)", never counted as passed
 * - 404/410/other 4xx/5xx/network errors/pattern mismatch: fail
 * Supports CONTESTBELL_URL for remote production checks.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { ApiResponse, Contest } from "../app/types";
import { getContestsSnapshot } from "../lib/contest-service";

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, rawVal] = match;
    if (!process.env[key]) {
      process.env[key] = rawVal.replace(/^["']|["']$/g, "");
    }
  }
}

function matchesPlatformPattern(c: Contest): string | null {
  if (c.platform === "Codeforces") {
    if (!/^https:\/\/codeforces\.com\/contest\/\d+\/?$/.test(c.url)) {
      return `Expected codeforces.com/contest/{id}, got ${c.url}`;
    }
  } else if (c.platform === "CodeChef") {
    if (!/^https:\/\/www\.codechef\.com\/(?!contests\/?$)[A-Za-z0-9_-]+\/?$/.test(c.url)) {
      return `Expected www.codechef.com/{CODE}, got ${c.url}`;
    }
  } else if (c.platform === "LeetCode") {
    if (!/^https:\/\/leetcode\.com\/contest\/(weekly|biweekly)-contest-\d+\/?$/.test(c.url)) {
      return `Expected leetcode.com/contest/(weekly|biweekly)-contest-{n}, got ${c.url}`;
    }
  }
  return null;
}

type LinkResult =
  | { state: "passed"; status: number }
  | { state: "blocked"; status: number }
  | { state: "failed"; status: number | string; reason?: string };

async function checkUrl(url: string): Promise<LinkResult> {
  try {
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status === 405) {
      res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(10_000),
      });
    }

    if (res.status >= 200 && res.status < 400) {
      return { state: "passed", status: res.status };
    }
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return { state: "blocked", status: res.status };
    }
    return { state: "failed", status: res.status };
  } catch (err) {
    return {
      state: "failed",
      status: err instanceof Error ? err.message : "network error",
    };
  }
}

async function loadConfirmedContests(): Promise<Contest[]> {
  const baseUrl = process.env.CONTESTBELL_URL?.trim();
  if (baseUrl) {
    const target = `${baseUrl.replace(/\/$/, "")}/api/contests`;
    const res = await fetch(target, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${target}`);
    const payload = (await res.json()) as ApiResponse;
    return payload.contests.filter((c) => c.confidence === "confirmed");
  }

  loadEnvLocal();
  const snapshot = await getContestsSnapshot(true);
  return snapshot.contests.filter((c) => c.confidence === "confirmed");
}

async function main(): Promise<void> {
  const confirmed = await loadConfirmedContests();
  console.log(`Checking ${confirmed.length} confirmed contest URLs...\n`);

  let passed = 0;
  const blocked: { platform: string; url: string; status: number }[] = [];
  const failures: { platform: string; url: string; detail: string }[] = [];

  for (const c of confirmed) {
    if (!c.url) {
      console.log(`[UNVERIFIED] ---  ${c.platform.padEnd(13)} ${c.name} (link unavailable)`);
      continue;
    }
    const patternErr = matchesPlatformPattern(c);
    if (patternErr) {
      console.log(`[FAIL] pattern  ${c.platform.padEnd(13)} ${c.url} (${patternErr})`);
      failures.push({ platform: c.platform, url: c.url, detail: patternErr });
      continue;
    }

    const result = await checkUrl(c.url);
    if (result.state === "passed") {
      passed++;
      console.log(`[PASS] ${String(result.status).padEnd(8)} ${c.platform.padEnd(13)} ${c.url}`);
    } else if (result.state === "blocked") {
      blocked.push({ platform: c.platform, url: c.url, status: result.status });
      console.log(
        `[UNVERIFIED] ${result.status}  ${c.platform.padEnd(13)} ${c.url} — unverified (blocked)`
      );
    } else {
      failures.push({ platform: c.platform, url: c.url, detail: String(result.status) });
      console.log(`[FAIL] ${String(result.status).padEnd(8)} ${c.platform.padEnd(13)} ${c.url}`);
    }
  }

  console.log(
    `\nSummary: ${passed} passed, ${blocked.length} unverified (blocked), ${failures.length} failed (total ${confirmed.length}).`
  );
  if (failures.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("check:links failed:", err);
  process.exit(1);
});
