/**
 * Build-time check: verifies every platform in PLATFORMS map has a logo file.
 * Run with: npx tsx scripts/check-logos.ts
 * This is automatically called in next.config.ts.
 */
import * as fs from "fs";
import * as path from "path";
import { PLATFORMS } from "../lib/platforms";

const ROOT = path.join(process.cwd());
const missing: string[] = [];
const found: string[] = [];

for (const [name, meta] of Object.entries(PLATFORMS)) {
  if (!meta.logo) {
    console.log(`  [MONOGRAM] ${name} — using monogram fallback "${meta.monogram}"`);
    continue;
  }
  const fullPath = path.join(ROOT, "public", meta.logo.replace(/^\//, ""));
  if (!fs.existsSync(fullPath)) {
    missing.push(`  ✗ ${name}: ${meta.logo} NOT FOUND at ${fullPath}`);
  } else {
    found.push(`  ✓ ${name}: ${meta.logo}`);
  }
}

console.log("\n=== ContestBell Logo Check ===");
found.forEach(m => console.log(m));
if (missing.length > 0) {
  console.log("\nMISSING LOGOS:");
  missing.forEach(m => console.error(m));
  console.log(`\n${missing.length} logo file(s) missing. Using monogram fallbacks.`);
  // Non-fatal: log but don't fail the build
  // To make it fatal, uncomment: process.exit(1);
} else {
  console.log("\nAll platform logos found ✓");
}
