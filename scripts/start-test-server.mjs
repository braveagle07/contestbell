import { spawn } from "node:child_process";
import path from "node:path";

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

const env = { ...process.env };
if (env.VERIFY_CI === "1") {
  for (const key of CI_CLEARED_ENV_KEYS) {
    env[key] = "";
  }
}

const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
const child = spawn(
  process.execPath,
  [nextBin, "start", "-p", "4173", "-H", "127.0.0.1"],
  {
    stdio: "inherit",
    shell: false,
    env,
  }
);

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
