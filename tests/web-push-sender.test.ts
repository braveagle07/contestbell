import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  dispatchWebPushToSubscriptions,
  summarizePushBatch,
  type PushSubscriptionRow,
} from "../lib/web-push-sender";

test("dispatchWebPushToSubscriptions sets TTL/urgency, isolates errors, and deletes 404/410 subscriptions", async () => {
  const subs: PushSubscriptionRow[] = [
    { id: "sub-ok", endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "k1", auth: "a1" },
    { id: "sub-gone", endpoint: "https://fcm.googleapis.com/fcm/send/gone", p256dh: "k2", auth: "a2" },
    { id: "sub-500", endpoint: "https://updates.push.services.mozilla.com/wpush/v2/fail", p256dh: "k3", auth: "a3" },
  ];

  const deletedIds: string[] = [];
  const capturedOptions: { TTL?: number; urgency?: string }[] = [];
  const capturedPayloads: string[] = [];

  const mockSend = async (
    sub: { endpoint: string },
    payload?: string | Buffer | null,
    options?: { TTL?: number; urgency?: string }
  ) => {
    capturedOptions.push({ TTL: options?.TTL, urgency: options?.urgency });
    capturedPayloads.push(String(payload ?? ""));

    if (sub.endpoint.endsWith("/gone")) {
      const err = new Error("Gone") as Error & { statusCode: number; body: string };
      err.statusCode = 410;
      err.body = "unsubscribed";
      throw err;
    }
    if (sub.endpoint.endsWith("/fail")) {
      const err = new Error("Bad Gateway") as Error & { statusCode: number; body: string };
      err.statusCode = 502;
      err.body = "upstream error";
      throw err;
    }
    return { statusCode: 201, body: "", headers: {} };
  };

  const result = await dispatchWebPushToSubscriptions({
    subscriptions: subs,
    payload: {
      title: "Codeforces Round starts soon",
      body: "Starts in 15 min",
      url: "/contests/cf-100",
      tag: "cf-100::15m",
    },
    onDeleteExpired: async (id) => {
      deletedIds.push(id);
    },
    sendFn: mockSend as never,
  });

  assert.equal(result.sent, 1);
  assert.equal(result.expiredRemoved, 1);
  assert.equal(result.failed, 1);
  assert.deepEqual(deletedIds, ["sub-gone"]);
  assert.equal(result.results.length, 3);
  assert.equal(result.results[0].outcome, "sent");
  assert.equal(result.results[1].outcome, "expired-removed");
  assert.equal(result.results[2].outcome, "failed");
  assert.equal(result.results[2].statusCode, 502);

  for (const opts of capturedOptions) {
    assert.equal(opts.TTL, 1800);
    assert.equal(opts.urgency, "high");
  }

  const parsedPayload = JSON.parse(capturedPayloads[0]) as Record<string, unknown>;
  assert.equal(parsedPayload.tag, "cf-100::15m");
  assert.equal(parsedPayload.renotify, false);
  assert.deepEqual(parsedPayload.vibrate, [200, 100, 200]);
});

test("summarizePushBatch returns clear user-facing copy", () => {
  assert.equal(
    summarizePushBatch({ total: 1, sent: 1, expiredRemoved: 0, failed: 0, results: [] }),
    "Delivered to the push service for 1 device"
  );
  assert.equal(
    summarizePushBatch({ total: 1, sent: 0, expiredRemoved: 1, failed: 0, results: [] }),
    "Subscription expired, please turn alerts off and on again"
  );
  assert.match(
    summarizePushBatch({
      total: 1,
      sent: 0,
      expiredRemoved: 0,
      failed: 1,
      results: [
        {
          subscriptionId: "s1",
          endpointHost: "fcm.googleapis.com",
          outcome: "failed",
          statusCode: 502,
          error: "Bad Gateway",
        },
      ],
    }),
    /HTTP 502/
  );
});

test("public/sw.js handles pushsubscriptionchange, waitUntil, and non-silent notifications", () => {
  const swPath = path.resolve(process.cwd(), "public", "sw.js");
  const swSource = fs.readFileSync(swPath, "utf8");
  const swCode = swSource.replace(/\/\/[^\n]*/g, "");
  assert.match(swCode, /pushsubscriptionchange/);
  assert.match(swCode, /\/api\/push\/subscribe/);
  assert.match(swCode, /waitUntil/);
  assert.match(swCode, /renotify:\s*(false|payload\.renotify)/);
  assert.doesNotMatch(swCode, /silent:\s*true/);
});
