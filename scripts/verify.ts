/**
 * Verification pipeline:
 * Default (`npm run verify`): lint -> tsc -> test:unit -> build -> test:e2e -> check:data -> check:patterns -> check:links
 * CI (`npm run verify:ci` / `--ci`): lint -> tsc -> test:unit -> build -> test:e2e (100% deterministic, zero secrets/network)
 */
import { spawnSync } from "node:child_process";

interface Step {
  name: string;
  cmd: string;
  args: string[];
}

const isCi = process.argv.includes("--ci");

const CI_STEPS: Step[] = [
  { name: "lint", cmd: "npm", args: ["run", "lint"] },
  { name: "tsc", cmd: "npx", args: ["tsc", "--noEmit"] },
  { name: "test:unit", cmd: "npm", args: ["run", "test:unit"] },
  { name: "build", cmd: "npm", args: ["run", "build"] },
  { name: "test:e2e", cmd: "npm", args: ["run", "test:e2e"] },
];

const LIVE_STEPS: Step[] = [
  { name: "check:data", cmd: "npm", args: ["run", "check:data"] },
  { name: "check:patterns", cmd: "npm", args: ["run", "check:patterns"] },
  { name: "check:links", cmd: "npm", args: ["run", "check:links"] },
];

const STEPS: Step[] = isCi ? CI_STEPS : [...CI_STEPS, ...LIVE_STEPS];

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
  const proc = spawnSync(step.cmd, step.args, {
    stdio: "inherit",
    shell: process.platform === "win32",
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
