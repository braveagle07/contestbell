import test from "node:test";
import assert from "node:assert/strict";
import { fetchJsonWithRetry } from "../lib/fetch-resilience";
import { getContestSourceHealth } from "../lib/contest-service";

test("fetchJsonWithRetry retries once on transient 503 and returns parsed JSON", async () => {
  let calls = 0;
  const mockFetch = (async () => {
    calls++;
    if (calls === 1) {
      return new Response("upstream busy", { status: 503 });
    }
    return new Response(JSON.stringify({ ok: true, count: 3 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const res = await fetchJsonWithRetry<{ ok: boolean; count: number }>(
    "https://example.invalid/feed",
    { fetchImpl: mockFetch, backoffMs: 0 }
  );

  assert.equal(calls, 2);
  assert.equal(res.ok, true);
  assert.equal(res.retryAttempted, true);
  assert.equal(res.data?.count, 3);
});

test("fetchJsonWithRetry does NOT retry permanent 403 or 404 responses", async () => {
  for (const status of [403, 404]) {
    let calls = 0;
    const mockFetch = (async () => {
      calls++;
      return new Response("forbidden", { status });
    }) as typeof fetch;

    const res = await fetchJsonWithRetry("https://example.invalid/protected", {
      fetchImpl: mockFetch,
      backoffMs: 0,
    });

    assert.equal(calls, 1);
    assert.equal(res.ok, false);
    assert.equal(res.status, status);
    assert.equal(res.retryAttempted, false);
  }
});

test("getContestSourceHealth never exposes provider names or secrets", async () => {
  const payload = await getContestSourceHealth(false);
  const raw = JSON.stringify(payload);
  assert.ok(["ok", "degraded", "failing"].includes(payload.status));
  assert.ok("primary" in payload.sources);
  assert.ok("supplemental" in payload.sources);
  assert.equal(/clist/i.test(raw), false);
  assert.equal(/api_?key/i.test(raw), false);
});
