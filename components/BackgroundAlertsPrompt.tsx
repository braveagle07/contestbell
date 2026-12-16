"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BellRing, Smartphone, X } from "lucide-react";
import {
  FIRST_REMINDER_PROMPT_EVENT,
  getBrowserNotificationPermission,
  shouldShowBackgroundAlertsPrompt,
} from "@/lib/notifications";
import { useNow } from "@/lib/now";
import { PREFS_CHANGE_EVENT, localPrefs } from "@/lib/prefs";
import {
  detectPushSupport,
  hasActivePushSubscription,
  subscribeBrowserToWebPush,
} from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";

interface BackgroundAlertsPromptProps {
  mode: "inline" | "modal";
  hasLocalSub?: boolean;
  onEnabled?: () => void;
  onDismissed?: () => void;
}

function subscribePrefs(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PREFS_CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export default function BackgroundAlertsPrompt({
  mode,
  hasLocalSub,
  onEnabled,
  onDismissed,
}: BackgroundAlertsPromptProps) {
  const auth = useAuth();
  const isSignedIn = Boolean(auth.user);

  const [modalOpen, setModalOpen] = useState(false);
  const [detectedSub, setDetectedSub] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permOverride, setPermOverride] = useState<
    NotificationPermission | "unsupported" | null
  >(null);

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const nowMs = useNow();

  const dismissedAtMs = useSyncExternalStore(
    subscribePrefs,
    () => localPrefs.getPushPromptDismissedAt(),
    () => null
  );

  const pushSupportJson = useSyncExternalStore(
    () => () => {},
    () => JSON.stringify(detectPushSupport()),
    () =>
      JSON.stringify({
        supported: false,
        vapidConfigured: false,
        isIos: false,
        isStandalone: false,
        needsIosHomeScreenInstall: false,
        permission: "unsupported",
      })
  );
  const pushSupport = JSON.parse(pushSupportJson) as ReturnType<
    typeof detectPushSupport
  >;

  useEffect(() => {
    if (!isSignedIn || hasLocalSub !== undefined) return;
    let active = true;
    void hasActivePushSubscription().then((sub) => {
      if (active) setDetectedSub(sub);
    });
    return () => {
      active = false;
    };
  }, [isSignedIn, hasLocalSub]);

  const effectiveHasSub =
    (hasLocalSub ?? detectedSub) || auth.pushEndpointCount > 0;
  const resolvedPerm =
    permOverride ?? (mounted ? getBrowserNotificationPermission() : "default");

  const eligible =
    mounted &&
    nowMs !== null &&
    shouldShowBackgroundAlertsPrompt({
      isSignedIn,
      hasReminder: mode === "modal",
      isOnRemindersPage: mode === "inline",
      permission: resolvedPerm,
      supported: pushSupport.supported,
      needsIosHomeScreenInstall: pushSupport.needsIosHomeScreenInstall,
      vapidConfigured: pushSupport.vapidConfigured,
      hasSubscription: effectiveHasSub,
      dismissedAtMs,
      nowMs,
    });

  useEffect(() => {
    if (mode !== "modal") return;
    const onFirstReminder = () => {
      const ok = shouldShowBackgroundAlertsPrompt({
        isSignedIn: Boolean(auth.user),
        hasReminder: true,
        isOnRemindersPage: false,
        permission: permOverride ?? getBrowserNotificationPermission(),
        supported: pushSupport.supported,
        needsIosHomeScreenInstall: pushSupport.needsIosHomeScreenInstall,
        vapidConfigured: pushSupport.vapidConfigured,
        hasSubscription: effectiveHasSub,
        dismissedAtMs: localPrefs.getPushPromptDismissedAt(),
        nowMs: Date.now(),
      });
      if (ok) {
        setErrorMsg(null);
        setModalOpen(true);
      }
    };
    window.addEventListener(FIRST_REMINDER_PROMPT_EVENT, onFirstReminder);
    return () =>
      window.removeEventListener(FIRST_REMINDER_PROMPT_EVENT, onFirstReminder);
  }, [
    mode,
    auth.user,
    permOverride,
    pushSupport.supported,
    pushSupport.needsIosHomeScreenInstall,
    pushSupport.vapidConfigured,
    effectiveHasSub,
  ]);

  const handleDismiss = () => {
    localPrefs.setPushPromptDismissedAt(Date.now());
    setModalOpen(false);
    onDismissed?.();
  };

  useEffect(() => {
    if (mode !== "modal" || !modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        localPrefs.setPushPromptDismissedAt(Date.now());
        setModalOpen(false);
        onDismissed?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, modalOpen, onDismissed]);

  const handleEnable = async () => {
    if (!auth.user) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await subscribeBrowserToWebPush();
    setLoading(false);
    setPermOverride(getBrowserNotificationPermission());
    if (res.ok) {
      setDetectedSub(true);
      await auth.refreshCloudState();
      setModalOpen(false);
      onEnabled?.();
    } else {
      setErrorMsg(res.error);
    }
  };

  if (!eligible) return null;
  if (mode === "modal" && !modalOpen) return null;

  const isIosInstall = pushSupport.needsIosHomeScreenInstall;

  const body = (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 border"
            style={{
              background: "var(--accent-glow)",
              borderColor: "var(--border-accent)",
              color: "var(--accent-text)",
            }}
          >
            {isIosInstall ? (
              <Smartphone size={17} aria-hidden="true" />
            ) : (
              <BellRing size={17} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h3
              className="text-sm font-semibold"
              style={{
                fontFamily: "var(--font-heading)",
                color: "var(--text-primary)",
              }}
            >
              Get alerted even when ContestBell is closed
            </h3>
            {isIosInstall ? (
              <p
                className="text-xs mt-1 leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                On iPhone or iPad, background alerts work after adding ContestBell
                to your Home Screen:
              </p>
            ) : (
              <p
                className="text-xs mt-1 leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                Turn on background notifications to get alerted on this device
                before confirmed contests start.
              </p>
            )}
          </div>
        </div>

        {mode === "modal" && (
          <button
            type="button"
            className="btn-icon !w-7 !h-7 flex-shrink-0"
            onClick={handleDismiss}
            aria-label="Close background alerts prompt"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {isIosInstall && (
        <ol
          className="pl-5 list-decimal space-y-1 text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          <li>
            Tap <strong>Share</strong> in Safari, then choose{" "}
            <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Open <strong>ContestBell</strong> from your Home Screen icon.
          </li>
          <li>
            Visit <strong>My Reminders</strong> and tap{" "}
            <strong>Enable alerts</strong>.
          </li>
        </ol>
      )}

      {errorMsg && (
        <p
          role="alert"
          className="text-xs font-medium"
          style={{ color: "var(--danger-text, #E5646B)" }}
        >
          {errorMsg}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isIosInstall && (
          <button
            type="button"
            className="btn-primary !text-xs"
            disabled={loading}
            onClick={() => void handleEnable()}
          >
            <BellRing size={13} aria-hidden="true" />
            <span>{loading ? "Enabling..." : "Enable alerts"}</span>
          </button>
        )}
        <button
          type="button"
          className="btn-ghost !text-xs"
          onClick={handleDismiss}
        >
          Not now
        </button>
      </div>
    </div>
  );

  if (mode === "inline") {
    return (
      <section
        className="detail-stat-card mb-6"
        aria-label="Get alerted even when ContestBell is closed"
      >
        {body}
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Get alerted even when ContestBell is closed"
    >
      <div
        className="detail-stat-card w-full max-w-md shadow-2xl"
        style={{
          background: "var(--bg-raised)",
          borderColor: "var(--border-accent)",
        }}
      >
        {body}
      </div>
    </div>
  );
}
