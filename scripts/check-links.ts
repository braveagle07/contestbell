/**
 * Verifies every confirmed contest URL resolves without 404/5xx/network failures.
 * Run manually via: npm run check:links
 */
import * as fs from "node:fs";
import * as path from "node:path";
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

async function checkUrl(url: string): Promise<{ ok: boolean; status: number | string; note?: string }> {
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
      return { ok: true, status: res.status };
    }
    if (res.status === 403) {
      // Anti-bot / WAF challenges on public contest pages are not 404s
      return { ok: true, status: 403, note: "blocked by WAF (not 404)" };
    }
    return { ok: false, status: res.status };
  } catch (err) {
    return {
      ok: false,
      status: err instanceof Error ? err.message : "network error",
    };
  }
}

async function main(): Promise<void> {
  loadEnvLocal();
  const snapshot = await getContestsSnapshot(true);
  const confirmed = snapshot.contests.filter((c) => c.confidence === "confirmed");

  console.log(`Checking ${confirmed.length} confirmed contest URLs...\n`);

  const failures: { id: string; platform: string; url: string; status: number | string }[] = [];

  for (const c of confirmed) {
    const result = await checkUrl(c.url);
    const label = result.ok ? (result.note ? "WARN" : "OK  ") : "FAIL";
    const extra = result.note ? ` (${result.note})` : "";
    console.log(`[${label}] ${result.status}  ${c.platform.padEnd(13)} ${c.url}${extra}`);
    if (!result.ok) {
      failures.push({ id: c.id, platform: c.platform, url: c.url, status: result.status });
    }
  }

  console.log(`\nChecked ${confirmed.length} confirmed URLs: ${failures.length} failure(s).`);
  if (failures.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("check:links failed:", err);
  process.exit(1);
});
