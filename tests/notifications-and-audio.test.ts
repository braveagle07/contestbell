import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  PUSH_PROMPT_COOLDOWN_MS,
  getNotificationStatusState,
  shouldShowBackgroundAlertsPrompt,
} from "../lib/notifications";
import { playBellChime, unlockBellAudio } from "../lib/bell-audio";

test("getNotificationStatusState maps On / Off / Blocked / Unsupported accurately", () => {
  assert.deepEqual(
    getNotificationStatusState({
      permission: "granted",
      supported: true,
      needsIosHomeScreenInstall: false,
      vapidConfigured: true,
      hasSubscription: true,
    }),
    { state: "On", reason: "subscribed" }
  );

  assert.deepEqual(
    getNotificationStatusState({
      permission: "default",
      supported: true,
      needsIosHomeScreenInstall: false,
      vapidConfigured: true,
      hasSubscription: false,
    }),
    { state: "Off", reason: "ready_off" }
  );

  assert.deepEqual(
    getNotificationStatusState({
      permission: "denied",
      supported: true,
      needsIosHomeScreenInstall: false,
      vapidConfigured: true,
      hasSubscription: false,
    }),
    { state: "Blocked", reason: "blocked" }
  );

  assert.deepEqual(
    getNotificationStatusState({
      permission: "default",
      supported: false,
      needsIosHomeScreenInstall: false,
      vapidConfigured: true,
      hasSubscription: false,
    }),
    { state: "Unsupported", reason: "browser_unsupported" }
  );

  assert.deepEqual(
    getNotificationStatusState({
      permission: "default",
      supported: false,
      needsIosHomeScreenInstall: true,
      vapidConfigured: true,
      hasSubscription: false,
    }),
    { state: "Unsupported", reason: "ios_home_screen" }
  );

  assert.deepEqual(
    getNotificationStatusState({
      permission: "default",
      supported: true,
      needsIosHomeScreenInstall: false,
      vapidConfigured: false,
      hasSubscription: false,
    }),
    { state: "Unsupported", reason: "not_configured" }
  );
});

test("shouldShowBackgroundAlertsPrompt enforces signed-in, permission, subscription, and 7-day cooldown", () => {
  const now = Date.UTC(2026, 11, 16, 10, 0, 0);
  const base = {
    isSignedIn: true,
    hasReminder: true,
    isOnRemindersPage: false,
    permission: "default" as const,
    supported: true,
    needsIosHomeScreenInstall: false,
    vapidConfigured: true,
    hasSubscription: false,
    dismissedAtMs: null,
    nowMs: now,
  };

  assert.equal(shouldShowBackgroundAlertsPrompt(base), true);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, isSignedIn: false }), false);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, hasReminder: false, isOnRemindersPage: false }), false);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, hasReminder: false, isOnRemindersPage: true }), true);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, permission: "granted" }), false);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, permission: "denied" }), false);
  assert.equal(shouldShowBackgroundAlertsPrompt({ ...base, hasSubscription: true }), false);

  // Within 7-day cooldown -> stay hidden
  assert.equal(
    shouldShowBackgroundAlertsPrompt({
      ...base,
      dismissedAtMs: now - (PUSH_PROMPT_COOLDOWN_MS - 60_000),
    }),
    false
  );

  // At or past 7 days -> eligible again
  assert.equal(
    shouldShowBackgroundAlertsPrompt({
      ...base,
      dismissedAtMs: now - PUSH_PROMPT_COOLDOWN_MS,
    }),
    true
  );

  // iOS Safari not installed to Home Screen still shows Add to Home Screen prompt
  assert.equal(
    shouldShowBackgroundAlertsPrompt({
      ...base,
      supported: false,
      needsIosHomeScreenInstall: true,
      vapidConfigured: false,
    }),
    true
  );
});

test("public/sw.js configures vibrate, requireInteraction: false, tag dedupe, and never silent: true", () => {
  const swPath = path.join(process.cwd(), "public", "sw.js");
  const swText = fs.readFileSync(swPath, "utf8");
  const swCodeOnly = swText.replace(/\/\/[^\n]*/g, "");
  assert.match(swCodeOnly, /vibrate:\s*\[\s*200\s*,\s*100\s*,\s*200\s*\]/);
  assert.match(swCodeOnly, /requireInteraction:\s*false/);
  assert.match(swCodeOnly, /silent:\s*false/);
  assert.match(swCodeOnly, /tag:\s*payload\.tag/);
  assert.doesNotMatch(swCodeOnly, /silent:\s*true/);
});

test("bell audio fails silently when AudioContext is absent and respects muted setting", async () => {
  assert.equal(await unlockBellAudio(), false);
  assert.equal(await playBellChime(), false);

  const g = globalThis as unknown as {
    window?: Record<string, unknown>;
  };
  const prevWindow = g.window;
  let audioCtxConstructed = 0;

  try {
    const store = new Map<string, string>([["cb-sound", "false"]]);
    g.window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      AudioContext: class MockAudioContext {
        constructor() {
          audioCtxConstructed += 1;
        }
      },
      dispatchEvent: () => true,
    };

    // Respects mute setting: never constructs or resumes AudioContext
    assert.equal(await playBellChime({ respectMute: true }), false);
    assert.equal(audioCtxConstructed, 0);
  } finally {
    if (prevWindow === undefined) {
      delete g.window;
    } else {
      g.window = prevWindow;
    }
  }
});
