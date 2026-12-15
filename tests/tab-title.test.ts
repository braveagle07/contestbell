import assert from "node:assert/strict";
import test from "node:test";
import type { Contest } from "../app/types";
import {
  INITIAL_TAB_TITLE_STATE,
  computeNextTabTitle,
  findTabCountdownTarget,
  getStaticRouteTitle,
} from "../lib/tab-title";
import {
  PUSH_ENDPOINT_STORAGE_KEY,
  performSignOutSequence,
  unsubscribeBrowserFromWebPush,
} from "../lib/push";

function makeContest(overrides: Partial<Contest> & { id: string; name: string }): Contest {
  const startMs = overrides.startMs ?? 2_000_000;
  const durationSec = overrides.durationSec ?? 7200;
  const endMs = overrides.endMs ?? startMs + durationSec * 1000;
  return {
    id: overrides.id,
    platform: overrides.platform ?? "Codeforces",
    name: overrides.name,
    url: overrides.url ?? "https://codeforces.com/contest/2299",
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec,
    status: "upcoming",
    kind: "rated",
    confidence: overrides.confidence ?? "confirmed",
    source: "official",
  };
}

test("static route titles match ContestBell, <Page> · ContestBell, and <Contest name> · ContestBell", () => {
  assert.equal(getStaticRouteTitle("/"), "ContestBell");
  assert.equal(getStaticRouteTitle("/reminders"), "My Reminders · ContestBell");
  assert.equal(getStaticRouteTitle("/settings"), "Settings · ContestBell");
  assert.equal(getStaticRouteTitle("/calendar"), "Calendar · ContestBell");
  assert.equal(getStaticRouteTitle("/contests"), "All Contests · ContestBell");
  assert.equal(
    getStaticRouteTitle("/contests/cf-2299", "Codeforces Round 999"),
    "Codeforces Round 999 · ContestBell"
  );
});

test("findTabCountdownTarget enforces signed-in, toggle ON, confirmed, unmuted, reminded, <=24h", () => {
  const nowMs = Date.UTC(2026, 11, 15, 10, 0, 0);
  const contests: Contest[] = [
    makeContest({
      id: "LeetCode:est-1",
      name: "Weekly Contest 533",
      confidence: "estimated",
      startMs: nowMs + 30 * 60_000,
    }),
    makeContest({
      id: "Codeforces:muted",
      name: "Muted Round",
      startMs: nowMs + 40 * 60_000,
    }),
    makeContest({
      id: "Codeforces:reminded",
      name: "Codeforces Round 999",
      startMs: nowMs + (55 * 60 + 57) * 1000,
    }),
    makeContest({
      id: "AtCoder:far",
      name: "ABC 499",
      startMs: nowMs + 25 * 3600 * 1000,
    }),
  ];

  const scheduledIds = new Set([
    "LeetCode:est-1",
    "Codeforces:muted",
    "Codeforces:reminded",
    "AtCoder:far",
  ]);
  const mutedIds = new Set(["Codeforces:muted"]);

  assert.equal(
    findTabCountdownTarget({
      contests,
      nowMs,
      isSignedIn: false,
      showCountdownInTitle: true,
      scheduledIds,
      mutedIds,
    }),
    null
  );

  assert.equal(
    findTabCountdownTarget({
      contests,
      nowMs,
      isSignedIn: true,
      showCountdownInTitle: false,
      scheduledIds,
      mutedIds,
    }),
    null
  );

  const active = findTabCountdownTarget({
    contests,
    nowMs,
    isSignedIn: true,
    showCountdownInTitle: true,
    scheduledIds,
    mutedIds,
  });
  assert.equal(active?.contest.id, "Codeforces:reminded");

  // Unreminded or >24h falls back to null -> static
  assert.equal(
    findTabCountdownTarget({
      contests,
      nowMs,
      isSignedIn: true,
      showCountdownInTitle: true,
      scheduledIds: new Set(["AtCoder:far"]),
      mutedIds: new Set(),
    }),
    null
  );
});

test("computeNextTabTitle updates once per minute above 60s and every second in final 60s", () => {
  const startMs = 10_000_000;
  const contest = makeContest({
    id: "Codeforces:2299",
    name: "Codeforces Round 999",
    startMs,
  });

  // Start at 55m 57s remaining
  let nowMs = startMs - (55 * 60 + 57) * 1000;
  let state = INITIAL_TAB_TITLE_STATE;

  const t0 = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: { contest, diffMs: startMs - nowMs },
    nowMs,
  });
  state = t0.nextState;
  assert.equal(t0.title, "(00:55:57) Codeforces Round 999");

  // 10s later (> 60s remaining): title MUST NOT update yet
  nowMs += 10_000;
  const t10 = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: { contest, diffMs: startMs - nowMs },
    nowMs,
  });
  state = t10.nextState;
  assert.equal(t10.title, "(00:55:57) Codeforces Round 999");

  // +50s more (total 60s elapsed): title updates once per minute
  nowMs += 50_000;
  const t60 = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: { contest, diffMs: startMs - nowMs },
    nowMs,
  });
  state = t60.nextState;
  assert.equal(t60.title, "(00:54:57) Codeforces Round 999");

  // Enter final 60s: 59s remaining -> updates every second
  nowMs = startMs - 59_000;
  const s59 = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: { contest, diffMs: startMs - nowMs },
    nowMs,
  });
  state = s59.nextState;
  assert.equal(s59.title, "(00:00:59) Codeforces Round 999");

  nowMs = startMs - 58_000;
  const s58 = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: { contest, diffMs: startMs - nowMs },
    nowMs,
  });
  state = s58.nextState;
  assert.equal(s58.title, "(00:00:58) Codeforces Round 999");

  // At 0 -> reverts cleanly to static title
  const ended = computeNextTabTitle(state, {
    staticTitle: "ContestBell",
    target: null,
    nowMs: startMs,
  });
  assert.equal(ended.title, "ContestBell");
});

test("unsubscribeBrowserFromWebPush unsubscribes browser & deletes device push_subscriptions row", async () => {
  const endpoint = "https://push.example/device-123";
  let swUnsubscribed = false;
  const fetchCalls: { url: string; method: string; body: string }[] = [];
  const store = new Map<string, string>([[PUSH_ENDPOINT_STORAGE_KEY, endpoint]]);

  const storageMock = {
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
  };

  const swMock = {
    getRegistration: async () =>
      ({
        pushManager: {
          getSubscription: async () => ({
            endpoint,
            unsubscribe: async () => {
              swUnsubscribed = true;
              return true;
            },
          }),
        },
      }) as unknown as ServiceWorkerRegistration,
  };

  const res = await unsubscribeBrowserFromWebPush({
    onlyIfEndpoint: true,
    swContainer: swMock,
    storage: storageMock,
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      fetchCalls.push({
        url: String(url),
        method: init?.method ?? "GET",
        body: String(init?.body ?? ""),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  assert.equal(res.unsubscribed, true);
  assert.equal(res.endpoint, endpoint);
  assert.equal(swUnsubscribed, true);
  assert.equal(store.has(PUSH_ENDPOINT_STORAGE_KEY), false);
  assert.deepEqual(fetchCalls, [
    {
      url: "/api/push/subscribe",
      method: "DELETE",
      body: JSON.stringify({ endpoint }),
    },
  ]);

  // If device has no endpoint, onlyIfEndpoint does not delete other devices
  const noopCalls: unknown[] = [];
  const emptyRes = await unsubscribeBrowserFromWebPush({
    onlyIfEndpoint: true,
    swContainer: { getRegistration: async () => undefined },
    storage: storageMock,
    fetchImpl: (async (url: string | URL | Request) => {
      noopCalls.push(url);
      return new Response(null, { status: 200 });
    }) as typeof fetch,
  });
  assert.equal(emptyRes.unsubscribed, false);
  assert.equal(noopCalls.length, 0);
});

test("performSignOutSequence stops in-tab engine immediately and deletes push before supabase sign-out", async () => {
  const order: string[] = [];
  await performSignOutSequence({
    stopInTabEngine: () => order.push("stopInTabEngine"),
    unsubscribePush: async () => {
      order.push("unsubscribePush");
    },
    supabaseSignOut: async () => {
      order.push("supabaseSignOut");
    },
    clearLocalState: () => order.push("clearLocalState"),
  });

  assert.deepEqual(order, [
    "stopInTabEngine",
    "unsubscribePush",
    "supabaseSignOut",
    "clearLocalState",
  ]);
});
