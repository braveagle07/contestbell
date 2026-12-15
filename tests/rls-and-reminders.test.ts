import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Contest } from "../app/types";
import {
  DEFAULT_REMINDER_OFFSETS,
  REMINDER_CHIP_OFFSETS,
  REMINDER_OFFSET_MS,
  canNotifyContest,
  normalizeReminderOffsets,
} from "../lib/prefs";
import { importLocalBundleToCloud } from "../lib/supabase/sync";
import { getSiteDisplayHost, getSiteUrl } from "../lib/site-url";

const ROOT = process.cwd();

const EXPECTED_TABLES = [
  "profiles",
  "favorites",
  "reminders",
  "prep_plans",
  "prep_tasks",
  "prev_contest_status",
  "contest_reviews",
  "notes",
  "push_subscriptions",
  "notification_log",
] as const;

test("Supabase migrations enable RLS, revoke anon, grant authenticated, and restrict policies on all 10 tables", () => {
  const migrationPath = path.join(ROOT, "supabase/migrations/202612060001_initial_schema.sql");
  assert.ok(fs.existsSync(migrationPath), "202612060001_initial_schema.sql must exist");

  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /GRANT\s+USAGE\s+ON\s+SCHEMA\s+public\s+TO\s+authenticated/i);

  for (const table of EXPECTED_TABLES) {
    assert.match(
      sql,
      new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+public\\.${table}\\b`, "i"),
      `Missing CREATE TABLE for ${table}`
    );
    assert.match(
      sql,
      new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, "i"),
      `Missing ENABLE ROW LEVEL SECURITY for ${table}`
    );
    assert.match(
      sql,
      new RegExp(`REVOKE\\s+ALL\\s+ON\\s+TABLE\\s+public\\.${table}\\s+FROM\\s+anon,\\s*public`, "i"),
      `Missing REVOKE FROM anon, public for ${table}`
    );
    assert.match(
      sql,
      new RegExp(`GRANT\\s+[A-Z,\\s]+ON\\s+TABLE\\s+public\\.${table}\\s+TO\\s+authenticated`, "i"),
      `Missing explicit GRANT to authenticated for ${table}`
    );
    assert.match(
      sql,
      new RegExp(`ON\\s+public\\.${table}\\s+FOR\\s+SELECT\\s+TO\\s+authenticated`, "i"),
      `Missing SELECT RLS policy for ${table}`
    );
  }

  // Confirmed-only guard at Postgres level
  assert.match(sql, /confidence\s+text\s+NOT\s+NULL\s+DEFAULT\s+'confirmed'\s+CHECK\s*\(confidence\s*=\s*'confirmed'\)/i);
  // Dedupe guard on notification_log and reminders
  assert.match(sql, /UNIQUE\s*\(user_id,\s*contest_id\)/i);
  assert.match(sql, /UNIQUE\s*\(user_id,\s*contest_id,\s*offset_key,\s*channel\)/i);
});

test("Client components and client libs never reference service role or cron secrets", () => {
  const clientDirs = ["components", "lib"];
  const disallowed = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "CRON_SECRET", "VAPID_PRIVATE_KEY"];

  for (const dir of clientDirs) {
    const absDir = path.join(ROOT, dir);
    for (const entry of fs.readdirSync(absDir, { recursive: true }) as string[]) {
      const full = path.join(absDir, entry);
      if (fs.statSync(full).isDirectory()) continue;
      if (!full.endsWith(".ts") && !full.endsWith(".tsx")) continue;
      // Server-only admin helper is explicitly excluded
      if (full.endsWith(path.join("lib", "supabase", "admin.ts"))) continue;
      const content = fs.readFileSync(full, "utf8");
      for (const secretName of disallowed) {
        assert.ok(
          !content.includes(secretName),
          `Client-accessible file ${full} must not reference ${secretName}`
        );
      }
    }
  }
});

test("Reminder offsets include exact 24h, 1h, 15m, at_start values without duplicates", () => {
  assert.deepEqual([...REMINDER_CHIP_OFFSETS], ["24h", "1h", "15m", "at_start"]);
  assert.deepEqual([...DEFAULT_REMINDER_OFFSETS], ["24h", "1h", "15m", "at_start"]);
  assert.equal(REMINDER_OFFSET_MS["24h"], 24 * 60 * 60 * 1000);
  assert.equal(REMINDER_OFFSET_MS["1h"], 60 * 60 * 1000);
  assert.equal(REMINDER_OFFSET_MS["15m"], 15 * 60 * 1000);
  assert.equal(REMINDER_OFFSET_MS["at_start"], 0);

  // Deduplicates and migrates legacy offset names cleanly
  const normalized = normalizeReminderOffsets(["1d", "24h", "1h", "30m", "15m", "at-start", "at_start"]);
  assert.deepEqual(normalized, ["24h", "1h", "15m", "at_start"]);
});

test("Local-to-cloud import deduplicates and skips estimated (EST.) contests", async () => {
  const upsertCalls: { table: string; rows: unknown; opts: unknown }[] = [];
  const updateCalls: { table: string; payload: unknown }[] = [];

  const mockSupabase = {
    from(table: string) {
      return {
        upsert(rows: unknown, opts: unknown) {
          upsertCalls.push({ table, rows, opts });
          return Promise.resolve({ error: null });
        },
        update(payload: unknown) {
          updateCalls.push({ table, payload });
          return {
            eq() {
              return Promise.resolve({ error: null });
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof importLocalBundleToCloud>[0];

  const baseContest = {
    platform: "Codeforces",
    startTime: "2026-12-10T14:35:00.000Z",
    endTime: "2026-12-10T16:35:00.000Z",
    startMs: Date.UTC(2026, 11, 10, 14, 35),
    endMs: Date.UTC(2026, 11, 10, 16, 35),
    durationSec: 7200,
    status: "upcoming" as const,
    kind: "rated" as const,
    source: "official" as const,
    url: "https://codeforces.com/contest/2300",
    name: "Codeforces Round 1000",
  };

  const confirmed: Contest = {
    ...baseContest,
    id: "Codeforces:2300",
    confidence: "confirmed",
  };
  const estimated: Contest = {
    ...baseContest,
    id: "LeetCode:est-weekly-540",
    platform: "LeetCode",
    name: "Weekly Contest 540",
    confidence: "estimated",
    source: "estimated",
    url: "",
  };

  assert.equal(canNotifyContest(confirmed), true);
  assert.equal(canNotifyContest(estimated), false);

  const result = await importLocalBundleToCloud(
    mockSupabase,
    { id: "user-123" } as Parameters<typeof importLocalBundleToCloud>[1],
    [confirmed, estimated],
    {
      reminderIds: ["Codeforces:2300", "LeetCode:est-weekly-540"],
      favoriteContestIds: ["Codeforces:2300"],
      favoritePlatforms: ["Codeforces"],
      offsetsByContest: { "Codeforces:2300": ["24h", "15m"] },
      defaultOffsets: ["24h", "1h", "15m", "at_start"],
      timezone: "Asia/Kolkata",
      palette: "violet",
      theme: "dark",
    }
  );

  // EST. contest was NOT imported into reminders; confirmed one WAS imported with ignoreDuplicates
  assert.equal(result.importedReminders, 1);
  assert.equal(result.importedFavorites, 2);

  const remCall = upsertCalls.find((c) => c.table === "reminders");
  assert.ok(remCall);
  assert.deepEqual(remCall.opts, { onConflict: "user_id,contest_id", ignoreDuplicates: true });
  const rows = remCall.rows as Array<{ contest_id: string; offsets: string[] }>;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].contest_id, "Codeforces:2300");
  assert.deepEqual(rows[0].offsets, ["24h", "15m"]);

  const profileCall = updateCalls.find((c) => c.table === "profiles");
  assert.ok(profileCall);
});

test("getSiteUrl and getSiteDisplayHost follow NEXT_PUBLIC_SITE_URL -> VERCEL_PROJECT_PRODUCTION_URL -> localhost", () => {
  const prevSite = process.env.NEXT_PUBLIC_SITE_URL;
  const prevVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const prevPubVercel = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;

  try {
    process.env.NEXT_PUBLIC_SITE_URL = "https://custom.contestbell.example/";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "preview.vercel.app";
    assert.equal(getSiteUrl(), "https://custom.contestbell.example");
    assert.equal(getSiteDisplayHost(), "custom.contestbell.example");

    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "contestbell-prod.vercel.app";
    assert.equal(getSiteUrl(), "https://contestbell-prod.vercel.app");
    assert.equal(getSiteDisplayHost(), "contestbell-prod.vercel.app");

    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    delete process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
    assert.equal(getSiteUrl(), "http://localhost:3000");
    assert.equal(getSiteDisplayHost(), "ContestBell");
  } finally {
    if (prevSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevSite;
    if (prevVercel === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevVercel;
    if (prevPubVercel === undefined) delete process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL = prevPubVercel;
  }
});

test("rls_isolation_test.sql catches both check_violation and insufficient_privilege and ends with ROLLBACK", () => {
  const rlsTestPath = path.join(ROOT, "supabase/tests/rls_isolation_test.sql");
  const sql = fs.readFileSync(rlsTestPath, "utf8");
  assert.match(sql, /WHEN\s+check_violation\s+OR\s+insufficient_privilege\s+THEN/i);
  for (const table of EXPECTED_TABLES) {
    assert.ok(sql.includes(table), `rls_isolation_test.sql must check ${table}`);
  }
  assert.match(sql, /'anon'/i);
  assert.match(sql, /ROLLBACK;\s*$/i);
});
