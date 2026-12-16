/* ContestBell Web Push Service Worker (RFC 8030 / iOS 16.4+ PWA / Android Chrome) */

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "ContestBell Reminder",
    body: "A scheduled contest reminder is due.",
    url: "/reminders",
    tag: "contestbell-reminder",
    icon: "/logos/brand/icon-192.png",
    badge: "/logos/brand/icon-192.png",
    vibrate: [200, 100, 200],
    renotify: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || payload.body,
        url: parsed.url || payload.url,
        tag: parsed.tag || payload.tag,
        icon: parsed.icon || payload.icon,
        badge: parsed.badge || payload.badge,
        vibrate: Array.isArray(parsed.vibrate) ? parsed.vibrate : payload.vibrate,
        renotify: typeof parsed.renotify === "boolean" ? parsed.renotify : false,
      };
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  // Always show system notification even when a ContestBell window is focused, inside event.waitUntil.
  // Never pass silent:true so OS plays its default notification sound when closed.
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon,
      badge: payload.badge,
      vibrate: payload.vibrate,
      requireInteraction: false,
      silent: false,
      tag: payload.tag,
      renotify: payload.renotify,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const appServerKey =
          event.oldSubscription &&
          event.oldSubscription.options &&
          event.oldSubscription.options.applicationServerKey;
        const sub =
          event.newSubscription ||
          (appServerKey
            ? await self.registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: appServerKey,
              })
            : await self.registration.pushManager.getSubscription());
        if (!sub) return;
        await fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: sub.toJSON(),
            userAgent:
              (typeof self.navigator !== "undefined" && self.navigator.userAgent) ||
              "service-worker-resubscribe",
          }),
        });
      } catch {
        // Ignore transient rotation failures until next user visit
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/reminders";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            await client.focus();
            if ("navigate" in client) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
