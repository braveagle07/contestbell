/**
 * Verification pipeline:
 * Default (`npm run verify`): lint -> tsc -> test:unit -> build -> test:e2e -> check:data -> check:patterns -> check:links
 * CI (`npm run verify:ci` / `--ci`): lint -> tsc -> test:unit -> build -> test:e2e (100% deterministic, zero secrets/network)
 */
import { spawnSync } from "node:child_process";
import path from "node:path";

interface Step {
  name: string;
  scriptPath: string;
  args: string[];
}

const isCi = process.argv.includes("--ci");

const CI_CLEARED_ENV_KEYS = [
  "CLIST_USERNAME",
  "CLIST_API_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "CRON_SECRET",
  "NEXT_PUBLIC_SITE_URL",
];

function nodeBin(...segments: string[]): string {
  return path.join(process.cwd(), "node_modules", ...segments);
}

const CI_STEPS: Step[] = [
  { name: "lint", scriptPath: nodeBin("eslint", "bin", "eslint.js"), args: [] },
  { name: "tsc", scriptPath: nodeBin("typescript", "bin", "tsc"), args: ["--noEmit"] },
  {
    name: "test:unit",
    scriptPath: nodeBin("tsx", "dist", "cli.mjs"),
    args: [
      "--test",
      "tests/estimates.test.ts",
      "tests/formatting.test.ts",
      "tests/motion-and-slug.test.ts",
      "tests/notifications.test.ts",
      "tests/previous-contests.test.ts",
      "tests/priority.test.ts",
      "tests/reliability.test.ts",
      "tests/dispatch-reminders.test.ts",
      "tests/rls-and-reminders.test.ts",
      "tests/timeline.test.ts",
    ],
  },
  // Ensure prebuild asset validation runs before `next build`
  { name: "check:logos", scriptPath: nodeBin("tsx", "dist", "cli.mjs"), args: ["scripts/check-logos.ts"] },
  { name: "build", scriptPath: nodeBin("next", "dist", "bin", "next"), args: ["build"] },
  { name: "test:e2e", scriptPath: nodeBin("@playwright", "test", "cli.js"), args: ["test"] },
];

const LIVE_STEPS: Step[] = [
  { name: "check:data", scriptPath: nodeBin("tsx", "dist", "cli.mjs"), args: ["scripts/check-data.ts"] },
  { name: "check:patterns", scriptPath: nodeBin("tsx", "dist", "cli.mjs"), args: ["scripts/check-link-patterns.ts"] },
  { name: "check:links", scriptPath: nodeBin("tsx", "dist", "cli.mjs"), args: ["scripts/check-links.ts"] },
];

const STEPS: Step[] = isCi ? CI_STEPS : [...CI_STEPS, ...LIVE_STEPS];

const stepEnv: NodeJS.ProcessEnv = { ...process.env };
if (isCi) {
  stepEnv.VERIFY_CI = "1";
  for (const key of CI_CLEARED_ENV_KEYS) {
    // Explicit empty string prevents @next/env from loading .env.local secrets locally
    stepEnv[key] = "";
  }
}

interface Result {
  name: string;
  passed: boolean;
  durationSec: string;
}

const results: Result[] = [];
let overallOk = true;

for (const step of STEPS) {
  console.log(`\n========== [${step.name}] ==========`);
  const start = Date.now();
  const proc = spawnSync(process.execPath, [step.scriptPath, ...step.args], {
    stdio: "inherit",
    shell: false,
    env: stepEnv,
  });
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  const passed = proc.status === 0;
  results.push({ name: step.name, passed, durationSec });

  if (!passed) {
    overallOk = false;
    break;
  }
}

console.log("\n================ VERIFY SUMMARY ================");
for (const r of results) {
  const badge = r.passed ? "PASS" : "FAIL";
  console.log(`  [${badge}] ${r.name.padEnd(14)} (${r.durationSec}s)`);
}
for (const step of STEPS.slice(results.length)) {
  console.log(`  [SKIP] ${step.name.padEnd(14)} (stopped on earlier failure)`);
}
console.log("================================================");
console.log(`OVERALL: ${overallOk ? "PASS" : "FAIL"}`);

if (!overallOk) {
  process.exit(1);
}
