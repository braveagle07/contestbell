/**
 * Prints, per platform, how many active/confirmed contest URLs match verified platform patterns,
 * how many cleanly report "Link unavailable" (url === ""), and exits non-zero on pattern mismatches.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import type { ApiResponse, Contest } from "../app/types";
import { isVerifiedDirectUrl } from "../lib/contests";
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

async function loadContests(): Promise<Contest[]> {
  const baseUrl = process.env.CONTESTBELL_URL?.trim();
  if (baseUrl) {
    const target = `${baseUrl.replace(/\/$/, "")}/api/contests`;
    const res = await fetch(target, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${target}`);
    const payload = (await res.json()) as ApiResponse;
    return payload.contests;
  }

  loadEnvLocal();
  const snapshot = await getContestsSnapshot(true);
  return snapshot.contests;
}

async function main(): Promise<void> {
  const contests = await loadContests();
  const confirmed = contests.filter((c) => c.confidence === "confirmed");

  const stats = new Map<
    string,
    { total: number; matched: number; unavailable: number; mismatched: string[] }
  >();

  for (const c of confirmed) {
    const entry = stats.get(c.platform) ?? {
      total: 0,
      matched: 0,
      unavailable: 0,
      mismatched: [],
    };
    entry.total++;
    if (!c.url) {
      entry.unavailable++;
    } else if (isVerifiedDirectUrl(c.platform, c.url)) {
      entry.matched++;
    } else {
      entry.mismatched.push(`${c.name} -> ${c.url}`);
    }
    stats.set(c.platform, entry);
  }

  console.log("Verified Direct URL Pattern Counts by Platform:\n");
  let mismatchCount = 0;
  for (const [platform, row] of Array.from(stats.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    console.log(
      `  ${platform.padEnd(14)} matched=${row.matched}/${row.total}  unavailable=${row.unavailable}  mismatch=${row.mismatched.length}`
    );
    for (const bad of row.mismatched) {
      console.error(`    [MISMATCH] ${bad}`);
      mismatchCount++;
    }
  }

  if (mismatchCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("check:patterns failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
