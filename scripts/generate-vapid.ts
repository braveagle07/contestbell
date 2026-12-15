/**
 * Generates a fresh VAPID key pair and CRON_SECRET to stdout ONLY.
 * Paste the output into .env.local (never commit secrets to Git).
 */
import crypto from "node:crypto";
import { generateVAPIDKeys } from "web-push";

const keys = generateVAPIDKeys();
const cronSecret = crypto.randomBytes(32).toString("hex");

console.log("# Paste these server/push environment variables into .env.local and Vercel:");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("VAPID_SUBJECT=mailto:thedevasanth@gmail.com");
console.log(`CRON_SECRET=${cronSecret}`);
