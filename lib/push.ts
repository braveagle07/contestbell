"use client";

export interface PushSupportInfo {
  supported: boolean;
  vapidConfigured: boolean;
  isIos: boolean;
  isStandalone: boolean;
  needsIosHomeScreenInstall: boolean;
  permission: NotificationPermission | "unsupported";
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectPushSupport(): PushSupportInfo {
  if (typeof window === "undefined") {
    return {
      supported: false,
      vapidConfigured: false,
      isIos: false,
      isStandalone: false,
      needsIosHomeScreenInstall: false,
      permission: "unsupported",
    };
  }

  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const navStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  const displayStandalone = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const isStandalone = navStandalone || displayStandalone;

  const hasSw = "serviceWorker" in navigator;
  const hasPush = "PushManager" in window;
  const hasNotif = "Notification" in window;
  const vapidConfigured = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim());

  return {
    supported: hasSw && hasPush && hasNotif,
    vapidConfigured,
    isIos,
    isStandalone,
    needsIosHomeScreenInstall: isIos && !isStandalone,
    permission: hasNotif ? Notification.permission : "unsupported",
  };
}

export async function registerContestBellServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export async function subscribeBrowserToWebPush(): Promise<
  | { ok: true; subscription: PushSubscription; isIosStandalone: boolean }
  | { ok: false; error: string }
> {
  const info = detectPushSupport();
  if (info.needsIosHomeScreenInstall) {
    return {
      ok: false,
      error:
        "On iOS Safari, open Share -> Add to Home Screen, then launch ContestBell from your Home Screen before enabling push alerts.",
    };
  }
  if (!info.supported) {
    return {
      ok: false,
      error: "This browser does not support Service Worker Web Push notifications.",
    };
  }
  if (!info.vapidConfigured) {
    if (process.env.NODE_ENV === "development") {
      console.info("[ContestBell] Web Push keys are not configured for push subscription.");
    }
    return {
      ok: false,
      error: "Background browser notifications are coming soon. Use Calendar or .ics in the meantime.",
    };
  }

  const perm =
    Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
  if (perm !== "granted") {
    return {
      ok: false,
      error: "Notification permission was denied in browser settings.",
    };
  }

  const reg = await registerContestBellServiceWorker();
  if (!reg) {
    return { ok: false, error: "Could not register /sw.js service worker." };
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim();
  const existing = await reg.pushManager.getSubscription();
  const subscription =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));

  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      userAgent: navigator.userAgent,
      isIosStandalone: info.isIos && info.isStandalone,
    }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      ok: false,
      error: data.error ?? `Failed to save push subscription (HTTP ${res.status}).`,
    };
  }

  return { ok: true, subscription, isIosStandalone: info.isIos && info.isStandalone };
}
