import { sendNotification } from "web-push";

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSendResult {
  subscriptionId: string;
  endpointHost: string;
  outcome: "sent" | "expired-removed" | "failed";
  statusCode: number | null;
  error: string | null;
}

export interface PushBatchResult {
  sent: number;
  expiredRemoved: number;
  failed: number;
  results: PushSendResult[];
  summary: string;
  lastError: string | null;
}

export interface PushPayloadData {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon?: string;
  badge?: string;
  vibrate?: number[];
  renotify?: boolean;
}

function safeEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return "push-service";
  }
}

export function summarizePushBatch(counts: {
  total: number;
  sent: number;
  expiredRemoved: number;
  failed: number;
  results: PushSendResult[];
}): string {
  if (counts.total === 0) {
    return "No active push subscriptions found for your account. Turn background alerts on first.";
  }
  if (counts.sent > 0 && counts.expiredRemoved === 0 && counts.failed === 0) {
    return `Delivered to the push service for ${counts.sent} device${counts.sent === 1 ? "" : "s"}`;
  }
  if (counts.sent > 0) {
    return `Delivered to the push service for ${counts.sent} device${counts.sent === 1 ? "" : "s"} (${counts.expiredRemoved} expired removed, ${counts.failed} failed)`;
  }
  if (counts.expiredRemoved > 0 && counts.failed === 0) {
    return "Subscription expired, please turn alerts off and on again";
  }
  const firstFail = counts.results.find((r) => r.outcome === "failed");
  const codeText = firstFail?.statusCode ? `HTTP ${firstFail.statusCode}` : "network error";
  return `Push delivery failed (${codeText}): ${firstFail?.error ?? "Unknown error"}`;
}

/**
 * Shared sender used by both `/api/notifications/dispatch` and `/api/push/test`.
 * Sends with TTL=1800 and urgency=high, isolates each device in try/catch,
 * deletes 404/410 expired endpoints, and records detailed status codes on failures.
 */
export async function dispatchWebPushToSubscriptions(params: {
  subscriptions: PushSubscriptionRow[];
  payload: PushPayloadData;
  onDeleteExpired: (subscriptionId: string) => Promise<void>;
  sendFn?: typeof sendNotification;
}): Promise<PushBatchResult> {
  const {
    subscriptions,
    payload,
    onDeleteExpired,
    sendFn = sendNotification,
  } = params;

  const serializedPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url,
    tag: payload.tag,
    icon: payload.icon ?? "/logos/brand/icon-192.png",
    badge: payload.badge ?? "/logos/brand/icon-192.png",
    vibrate: payload.vibrate ?? [200, 100, 200],
    renotify: payload.renotify ?? false,
  });

  const results: PushSendResult[] = [];
  let sent = 0;
  let expiredRemoved = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (const sub of subscriptions) {
    const endpointHost = safeEndpointHost(sub.endpoint);
    try {
      const response = await sendFn(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        serializedPayload,
        {
          TTL: 1800,
          urgency: "high",
        }
      );
      const statusCode =
        typeof (response as { statusCode?: number })?.statusCode === "number"
          ? (response as { statusCode: number }).statusCode
          : 201;
      sent++;
      results.push({
        subscriptionId: sub.id,
        endpointHost,
        outcome: "sent",
        statusCode,
        error: null,
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: number })?.statusCode === "number"
          ? (err as { statusCode: number }).statusCode
          : null;
      const rawBody = (err as { body?: string })?.body;
      const errMsg = [
        err instanceof Error ? err.message : String(err),
        typeof rawBody === "string" && rawBody.trim() ? rawBody.trim().slice(0, 180) : "",
      ]
        .filter(Boolean)
        .join(" — ");

      if (statusCode === 404 || statusCode === 410) {
        await onDeleteExpired(sub.id).catch(() => {});
        expiredRemoved++;
        lastError = `HTTP ${statusCode} (expired subscription removed)`;
        results.push({
          subscriptionId: sub.id,
          endpointHost,
          outcome: "expired-removed",
          statusCode,
          error: lastError,
        });
      } else {
        failed++;
        lastError = statusCode ? `HTTP ${statusCode}: ${errMsg}` : errMsg;
        results.push({
          subscriptionId: sub.id,
          endpointHost,
          outcome: "failed",
          statusCode,
          error: lastError,
        });
      }
    }
  }

  return {
    sent,
    expiredRemoved,
    failed,
    results,
    summary: summarizePushBatch({
      total: subscriptions.length,
      sent,
      expiredRemoved,
      failed,
      results,
    }),
    lastError,
  };
}
