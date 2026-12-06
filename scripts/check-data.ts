/**
 * Validates the live /api/contests schema, timestamps, URLs, and platform coverage.
 * Uses CONTESTBELL_URL when set (e.g. in scheduled watch workflow), otherwise calls getContestsSnapshot(true).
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

function assertValidUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

import { isVerifiedDirectUrl } from "../lib/contests";

function validateContest(c: Contest, refNowMs: number): string[] {
  const errs: string[] = [];
  if (!c.id || !c.id.includes(":")) errs.push(`Invalid id: ${c.id}`);
  if (!c.platform || typeof c.platform !== "string") errs.push(`Missing platform on ${c.id}`);
  if (!c.name || typeof c.name !== "string") errs.push(`Missing name on ${c.id}`);
  if (c.confidence === "confirmed") {
    if (c.url !== "" && (!assertValidUrl(c.url) || !isVerifiedDirectUrl(c.platform, c.url))) {
      errs.push(`Unverified confirmed URL on ${c.id}: ${c.url}`);
    }
  } else if (!assertValidUrl(c.url)) {
    errs.push(`Invalid URL on ${c.id}: ${c.url}`);
  }
  if (!Number.isFinite(c.startMs) || c.startMs <= 0) errs.push(`Invalid startMs on ${c.id}`);
  if (!Number.isFinite(c.endMs) || c.endMs <= c.startMs) errs.push(`Invalid endMs on ${c.id}`);
  if (!Number.isFinite(c.durationSec) || c.durationSec <= 0) errs.push(`Invalid durationSec on ${c.id}`);
  if (!["live", "upcoming", "ended"].includes(c.status)) errs.push(`Invalid status on ${c.id}: ${c.status}`);
  if (!["rated", "unrated", "long", "other"].includes(c.kind)) errs.push(`Invalid kind on ${c.id}: ${c.kind}`);
  if (!["confirmed", "estimated"].includes(c.confidence)) errs.push(`Invalid confidence on ${c.id}: ${c.confidence}`);
  if (!["official", "aggregator", "estimated"].includes(c.source)) errs.push(`Invalid source on ${c.id}: ${c.source}`);

  if (c.endMs <= refNowMs) {
    errs.push(`Ended contest present in response: ${c.id}`);
  }
  if (c.status === "upcoming" && c.startMs <= refNowMs) {
    errs.push(`Upcoming contest has startMs in the past: ${c.id}`);
  }

  return errs;
}

async function fetchPayload(): Promise<ApiResponse> {
  const baseUrl = process.env.CONTESTBELL_URL?.trim();
  if (baseUrl) {
    const target = `${baseUrl.replace(/\/$/, "")}/api/contests`;
    console.log(`Validating live endpoint: ${target}`);
    const res = await fetch(target, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${target}`);
    }
    return (await res.json()) as ApiResponse;
  }

  loadEnvLocal();
  return getContestsSnapshot(true);
}

async function main(): Promise<void> {
  const payload = await fetchPayload();
  const errors: string[] = [];

  if (!payload || !Array.isArray(payload.contests)) {
    throw new Error("Response missing contests array");
  }
  if (!Number.isFinite(payload.serverTime)) {
    errors.push("Missing numeric serverTime");
  }
  if (!payload.cachedAt || Number.isNaN(Date.parse(payload.cachedAt))) {
    errors.push("Invalid cachedAt timestamp");
  }
  if (!payload.status || !payload.status.primary || !payload.status.supplemental) {
    errors.push("Missing status object");
  }

  // Ensure provider name never leaks into API payload
  const rawJson = JSON.stringify(payload);
  if (/clist/i.test(rawJson)) {
    errors.push('Provider name "Clist" leaked in /api/contests payload');
  }

  const refNow = payload.serverTime || Date.now();
  for (const contest of payload.contests) {
    errors.push(...validateContest(contest, refNow));
  }

  const requiredPlatforms = ["Codeforces", "CodeChef", "LeetCode"];
  const confirmedByPlatform = new Map<string, number>();
  for (const c of payload.contests) {
    if (c.confidence === "confirmed") {
      confirmedByPlatform.set(c.platform, (confirmedByPlatform.get(c.platform) ?? 0) + 1);
    }
  }

  for (const p of requiredPlatforms) {
    const count = confirmedByPlatform.get(p) ?? 0;
    if (count === 0) {
      errors.push(`Zero confirmed contests returned for ${p}`);
    }
  }

  console.log(
    `Checked ${payload.contests.length} contests (` +
      requiredPlatforms.map((p) => `${p}: ${confirmedByPlatform.get(p) ?? 0} confirmed`).join(", ") +
      ")"
  );

  if (errors.length > 0) {
    console.error("\nData validation errors:");
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log("check:data PASSED");
}

main().catch((err) => {
  console.error("check:data failed:", err);
  process.exit(1);
});
