"use client";

export const PUSH_ENDPOINT_STORAGE_KEY = "cb-push-endpoint";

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
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return null;
  }
  return navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
}

export interface LocalPushDiagnostics {
  swRegistered: boolean;
  swState: "active" | "installing" | "waiting" | "missing" | "unsupported";
  hasDeviceSubscription: boolean;
  deviceEndpoint: string | null;
}

export async function getLocalPushDiagnostics(): Promise<LocalPushDiagnostics> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return {
      swRegistered: false,
      swState: "unsupported",
      hasDeviceSubscription: false,
      deviceEndpoint: null,
    };
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg) {
      return {
        swRegistered: false,
        swState: "missing",
        hasDeviceSubscription: false,
        deviceEndpoint: null,
      };
    }

    const swState: LocalPushDiagnostics["swState"] = reg.active
      ? "active"
      : reg.waiting
        ? "waiting"
        : reg.installing
          ? "installing"
          : "missing";

    const sub = await reg.pushManager.getSubscription();
    return {
      swRegistered: true,
      swState,
      hasDeviceSubscription: Boolean(sub),
      deviceEndpoint: sub?.endpoint ?? null,
    };
  } catch {
    return {
      swRegistered: false,
      swState: "missing",
      hasDeviceSubscription: false,
      deviceEndpoint: null,
    };
  }
}

export async function hasActivePushSubscription(): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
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
        "On iPhone or iPad, tap Share -> Add to Home Screen first, then open ContestBell from your Home Screen icon.",
    };
  }
  if (!info.supported) {
    return {
      ok: false,
      error: "Background push notifications are not supported in this browser.",
    };
  }
  if (!info.vapidConfigured) {
    if (process.env.NODE_ENV === "development") {
      console.info("[ContestBell] Background push keys are not configured.");
    }
    return {
      ok: false,
      error: "Background alerts are not configured on this server yet.",
    };
  }

  const perm =
    Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
  if (perm !== "granted") {
    return {
      ok: false,
      error: "Notifications are blocked in your browser settings.",
    };
  }

  const reg = await registerContestBellServiceWorker();
  if (!reg) {
    return { ok: false, error: "Could not register the notification service worker." };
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

  try {
    window.localStorage.setItem(PUSH_ENDPOINT_STORAGE_KEY, subscription.endpoint);
  } catch {}

  return { ok: true, subscription, isIosStandalone: info.isIos && info.isStandalone };
}

export async function unsubscribeBrowserFromWebPush(options?: {
  onlyIfEndpoint?: boolean;
  fetchImpl?: typeof fetch;
  swContainer?: Pick<ServiceWorkerContainer, "getRegistration"> | null;
  storage?: Pick<Storage, "getItem" | "removeItem"> | null;
}): Promise<{ unsubscribed: boolean; endpoint?: string }> {
  let endpoint: string | undefined;
  const sw =
    options?.swContainer !== undefined
      ? options.swContainer
      : typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window
        ? navigator.serviceWorker
        : null;
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  const fetchImpl = options?.fetchImpl ?? fetch;

  if (sw) {
    try {
      const reg = await Promise.race([
        sw.getRegistration("/"),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
      ]);
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => false);
      }
    } catch {
      // Ignore browser unsubscribe errors and fall back to stored endpoint / server cleanup
    }
  }

  if (!endpoint && storage) {
    try {
      const saved = storage.getItem(PUSH_ENDPOINT_STORAGE_KEY);
      if (saved && saved.trim()) endpoint = saved.trim();
    } catch {}
  }

  if (storage) {
    try {
      storage.removeItem(PUSH_ENDPOINT_STORAGE_KEY);
    } catch {}
  }

  if (options?.onlyIfEndpoint && !endpoint) {
    return { unsubscribed: false };
  }

  await fetchImpl("/api/push/subscribe", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  }).catch(() => null);

  return { unsubscribed: true, endpoint };
}

export async function performSignOutSequence(steps: {
  stopInTabEngine: () => void;
  unsubscribePush: () => Promise<unknown>;
  supabaseSignOut: () => Promise<unknown>;
  clearLocalState: () => void;
}): Promise<void> {
  // Stop in-tab notifications and live countdown UI immediately
  steps.stopInTabEngine();
  // Delete this device's push_subscriptions row BEFORE signing out so session cookies stay valid
  await steps.unsubscribePush().catch(() => null);
  await steps.supabaseSignOut().catch(() => null);
  steps.clearLocalState();
}
