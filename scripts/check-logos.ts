/**
 * Build-time check (runs in `npm run prebuild`):
 * Verifies every platform and brand logo path:
 * 1. Non-null and exists on disk
 * 2. Contains no spaces or uppercase letters
 * 3. Exact case matches disk entry (safe on case-sensitive Linux/Vercel)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { BRAND_LOGOS, PLATFORMS } from "../lib/platforms";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const failures: string[] = [];
const ok: string[] = [];

function verifyAsset(label: string, relUrl: string | null): void {
  if (!relUrl) {
    failures.push(`${label}: logo path is null`);
    return;
  }

  if (/[A-Z\s]/.test(relUrl)) {
    failures.push(`${label}: path contains uppercase or whitespace (${relUrl})`);
    return;
  }

  const trimmed = relUrl.replace(/^\//, "");
  const segments = trimmed.split("/");
  let currentDir = PUBLIC_DIR;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!fs.existsSync(currentDir)) {
      failures.push(`${label}: directory missing for ${relUrl}`);
      return;
    }
    const entries = fs.readdirSync(currentDir);
    if (!entries.includes(seg)) {
      const ciMatch = entries.find((e) => e.toLowerCase() === seg.toLowerCase());
      if (ciMatch) {
        failures.push(
          `${label}: case mismatch for ${relUrl} — referenced "${seg}" but disk has "${ciMatch}"`
        );
      } else {
        failures.push(`${label}: missing file ${path.join(PUBLIC_DIR, trimmed)}`);
      }
      return;
    }
    currentDir = path.join(currentDir, seg);
  }

  const stat = fs.statSync(currentDir);
  if (!stat.isFile() || stat.size === 0) {
    failures.push(`${label}: not a non-empty file (${relUrl})`);
    return;
  }

  ok.push(`${label}: ${relUrl}`);
}

for (const [name, meta] of Object.entries(PLATFORMS)) {
  verifyAsset(`Platform[${name}]`, meta.logo);
}

for (const [key, relUrl] of Object.entries(BRAND_LOGOS)) {
  verifyAsset(`Brand[${key}]`, relUrl);
}

console.log("=== ContestBell Asset Check ===");
for (const line of ok) {
  console.log(`  ✓ ${line}`);
}

if (failures.length > 0) {
  console.error("\nASSET CHECK FAILED:");
  for (const err of failures) {
    console.error(`  ✗ ${err}`);
  }
  process.exit(1);
}

console.log(`\nAll ${ok.length} platform & brand assets verified ✓`);
