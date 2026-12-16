"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCheck, Clock, ExternalLink, LogIn, X } from "lucide-react";
import type { Contest } from "@/app/types";
import { installBellAudioUnlock, playBellChime } from "@/lib/bell-audio";
import { contestToSlug } from "@/lib/contest-slug";
import { getCorrectedNow, resyncNow } from "@/lib/now";
import {
  NOTIF_INBOX_EVENT,
  appendInAppAlert,
  evaluateDueReminders,
  loadFiredReminderKeys,
  loadInAppAlerts,
  markAllInAppAlertsRead,
  markInAppAlertRead,
  persistFiredReminderKey,
  reminderFiredKey,
  type InAppNotificationItem,
} from "@/lib/notifications";
import { REMINDER_OFFSET_SHORT } from "@/lib/prefs";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { formatDisplayTime } from "@/lib/utils";
import PlatformLogo from "./PlatformLogo";

function subscribeInbox(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NOTIF_INBOX_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(NOTIF_INBOX_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

interface NotificationBellDropdownProps {
  onBellStrike?: () => void;
}

export default function NotificationBellDropdown({ onBellStrike }: NotificationBellDropdownProps) {
  const { activeContests, nowMs, mounted } = useContestData();
  const {
    timezone,
    notifScheduled,
    mutedSet,
    soundOn,
    getContestOffsets,
    notificationLog,
  } = useClientPrefs();
  const auth = useAuth();
  const pathname = usePathname() || "/";
  const isSignedIn = Boolean(auth.user);

  const [open, setOpen] = useState(false);
  const [liveBanner, setLiveBanner] = useState<InAppNotificationItem | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const firedSessionRef = useRef<Set<string>>(new Set());
  const didInitialCatchUpRef = useRef(false);

  const alertsJson = useSyncExternalStore(
    subscribeInbox,
    () => JSON.stringify(loadInAppAlerts()),
    () => "[]"
  );
  const inAppAlerts = useMemo(
    () => JSON.parse(alertsJson) as InAppNotificationItem[],
    [alertsJson]
  );

  // Unlock Web Audio on first user gesture so in-tab alerts can chime without blocking
  useEffect(() => {
    installBellAudioUnlock();
  }, []);

  const dispatchEvaluatedReminders = useCallback(
    (evalNowMs: number, catchUp: boolean) => {
      if (!auth.user || activeContests.length === 0) return;

      const alreadyFiredKeys = loadFiredReminderKeys();
      for (const k of firedSessionRef.current) alreadyFiredKeys.add(k);
      for (const entry of notificationLog) {
        alreadyFiredKeys.add(reminderFiredKey(entry.contestId, entry.offsetKey));
      }

      const due = evaluateDueReminders({
        contests: activeContests,
        nowMs: evalNowMs,
        scheduledIds: notifScheduled,
        mutedIds: mutedSet,
        getOffsets: getContestOffsets,
        timezone,
        alreadyFiredKeys,
        catchUp,
      });

      if (due.length === 0) return;

      for (const item of due) {
        if (firedSessionRef.current.has(item.key)) continue;
        firedSessionRef.current.add(item.key);
        persistFiredReminderKey(item.key);

        if (
          !item.isMissedCatchUp &&
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification(item.title, {
              body: item.body,
              icon: "/logos/brand/icon-192.png",
              tag: `${item.contest.id}-${item.offsetKey}`,
            });
          } catch {
            // Ignore browser notification errors in restricted contexts
          }
        }

        const alertEntry: InAppNotificationItem = {
          id: `fired-${item.key}`,
          contestId: item.contest.id,
          contestName: item.contest.name,
          platform: item.contest.platform,
          slug: item.slug,
          offsetKey: item.offsetKey,
          title: item.title,
          body: item.body,
          firedAtMs: evalNowMs,
          read: false,
          missedWhileAway: Boolean(item.isMissedCatchUp),
        };
        appendInAppAlert(alertEntry);
        setLiveBanner(alertEntry);
        onBellStrike?.();
        if (soundOn) {
          void playBellChime({ respectMute: true });
        }

        if (auth.user) {
          void auth.appendCloudNotificationLog({
            contestId: item.contest.id,
            contestName: item.contest.name,
            platform: item.contest.platform,
            offsetKey: item.offsetKey,
            channel: "in_app",
            status: "sent",
            scheduledForIso: new Date(item.fireAtMs).toISOString(),
          });
        }
      }
    },
    [
      auth,
      activeContests,
      notifScheduled,
      mutedSet,
      getContestOffsets,
      timezone,
      notificationLog,
      soundOn,
      onBellStrike,
    ]
  );

  // Continuous in-tab reminder evaluation aligned to the shared useNow() ticker (signed-in only)
  useEffect(() => {
    if (!auth.user) {
      firedSessionRef.current.clear();
      didInitialCatchUpRef.current = false;
      return;
    }
    if (!mounted || nowMs === null || activeContests.length === 0) return;

    const useCatchUp = !didInitialCatchUpRef.current;
    didInitialCatchUpRef.current = true;

    const timer = setTimeout(() => {
      dispatchEvaluatedReminders(nowMs, useCatchUp);
    }, 0);

    return () => clearTimeout(timer);
  }, [mounted, nowMs, auth.user, activeContests.length, dispatchEvaluatedReminders]);

  // Immediate catch-up evaluation on mobile background resume / bfcache / online
  useEffect(() => {
    if (!mounted || !auth.user) return;
    const onResume = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const syncedNow = resyncNow();
      dispatchEvaluatedReminders(syncedNow || getCorrectedNow(), true);
    };
    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("pageshow", onResume);
    window.addEventListener("focus", onResume);
    window.addEventListener("online", onResume);
    return () => {
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("pageshow", onResume);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("online", onResume);
    };
  }, [mounted, auth.user, dispatchEvaluatedReminders]);

  // Close dropdown on click outside / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const upcomingReminders = useMemo<Contest[]>(
    () =>
      isSignedIn
        ? activeContests
            .filter((c) => notifScheduled.has(c.id))
            .sort((a, b) => a.startMs - b.startMs)
            .slice(0, 6)
        : [],
    [isSignedIn, activeContests, notifScheduled]
  );

  const unreadCount = isSignedIn ? inAppAlerts.filter((a) => !a.read).length : 0;
  const hasUnreadOrActiveDot = isSignedIn && mounted && (unreadCount > 0 || notifScheduled.size > 0);

  return (
    <>
      <div className="relative" ref={containerRef}>
        <button
          type="button"
          className="btn-icon relative"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : "Notifications and reminders"
          }
          title="Notifications"
        >
          <Bell size={14} aria-hidden="true" />
          {hasUnreadOrActiveDot && (
            <span
              data-testid="header-bell-dot"
              data-unread={unreadCount > 0 ? "true" : "false"}
              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border"
              style={{
                background: unreadCount > 0 ? "var(--brand-amber)" : "var(--accent-primary)",
                borderColor: "var(--bg)",
              }}
              aria-hidden="true"
            />
          )}
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Notifications dropdown"
            className="absolute right-0 mt-2 w-[330px] sm:w-[370px] max-w-[calc(100vw-24px)] rounded-xl border shadow-2xl z-50 overflow-hidden"
            style={{
              background: "var(--bg-raised)",
              borderColor: "var(--border-hover)",
            }}
          >
            <div
              className="px-4 py-3 flex items-center justify-between gap-2 border-b"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-2">
                <Bell size={14} style={{ color: "var(--brand-amber)" }} aria-hidden="true" />
                <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span
                    className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                    style={{
                      background: "var(--amber-glow)",
                      color: "var(--text-amber)",
                    }}
                  >
                    {unreadCount} new
                  </span>
                )}
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllInAppAlertsRead()}
                  className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
                  style={{ color: "var(--accent-text)" }}
                >
                  <CheckCheck size={13} aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            {!isSignedIn ? (
              <div className="p-4 space-y-3">
                <p className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Sign in with Google to get reminders
                </p>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Get in-tab and background alerts before your contests start. Calendar and .ics exports work without signing in.
                </p>
                <button
                  type="button"
                  className="btn-primary !text-xs w-full justify-center"
                  onClick={() => {
                    setOpen(false);
                    void auth.signInWithGoogle(pathname);
                  }}
                >
                  <LogIn size={13} aria-hidden="true" />
                  <span>Sign in with Google</span>
                </button>
              </div>
            ) : (
              <div className="max-h-[380px] overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
              {/* Recent fired alerts */}
              <div className="p-3">
                <p className="text-xs font-semibold mb-2" style={{ color: "var(--text-muted)" }}>
                  Recent alerts
                </p>
                {inAppAlerts.length === 0 ? (
                  <p className="text-xs py-1" style={{ color: "var(--text-muted)" }}>
                    No alerts have fired in this browser yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {inAppAlerts.slice(0, 6).map((alert) => {
                      const href = alert.slug ? `/contests/${alert.slug}` : "/reminders";
                      return (
                        <li
                          key={alert.id}
                          className="rounded-md p-2.5 border transition-colors"
                          style={{
                            borderColor: alert.read ? "var(--border)" : "var(--border-amber)",
                            background: alert.read ? "transparent" : "var(--amber-glow)",
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={href}
                              onClick={() => {
                                markInAppAlertRead(alert.id);
                                setOpen(false);
                              }}
                              className="text-xs font-semibold hover:underline block"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {alert.title}
                            </Link>
                            {!alert.read && (
                              <span
                                className="w-2 h-2 rounded-full flex-shrink-0 mt-1"
                                style={{ background: "var(--brand-amber)" }}
                                aria-label="Unread alert"
                              />
                            )}
                          </div>
                          <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                            {alert.body}
                          </p>
                          {alert.missedWhileAway && (
                            <span
                              className="inline-block mt-1 text-[10px] font-mono px-1.5 py-0.5 rounded border"
                              style={{
                                borderColor: "var(--border-amber)",
                                background: "var(--amber-glow)",
                                color: "var(--text-amber)",
                              }}
                            >
                              Missed while you were away
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Upcoming reminders */}
              <div className="p-3" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                    Upcoming reminders
                  </p>
                  <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {upcomingReminders.length} scheduled
                  </span>
                </div>
                {upcomingReminders.length === 0 ? (
                  <p className="text-xs py-1" style={{ color: "var(--text-muted)" }}>
                    No upcoming contests scheduled. Click Remind me on any confirmed contest.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {upcomingReminders.map((c) => {
                      const offsets = getContestOffsets(c.id);
                      const slug = contestToSlug(c);
                      return (
                        <li key={c.id}>
                          <Link
                            href={`/contests/${slug}`}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-2.5 p-2 rounded-md border hover:border-[var(--border-hover)] transition-colors"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <PlatformLogo platform={c.platform} size={28} />
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-xs font-medium truncate"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {c.name}
                              </p>
                              <p className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                                <Clock size={10} className="inline mr-1" aria-hidden="true" />
                                {formatDisplayTime(c.startMs, timezone)}
                                {offsets.length > 0 && (
                                  <>
                                    {" · "}
                                    {offsets.map((o) => REMINDER_OFFSET_SHORT[o]).join(", ")}
                                  </>
                                )}
                              </p>
                            </div>
                            <ExternalLink size={12} style={{ color: "var(--text-muted)" }} aria-hidden="true" />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              </div>
            )}

            <div
              className="px-4 py-2.5 border-t flex items-center justify-between gap-2"
              style={{ borderColor: "var(--border)", background: "var(--bg-overlay)" }}
            >
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Alerts fire while open · .ics always works
              </span>
              <Link
                href="/reminders"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold hover:underline flex-shrink-0"
                style={{ color: "var(--accent-text)" }}
              >
                Manage &rarr;
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* In-tab toast popup when a scheduled reminder triggers */}
      {isSignedIn && liveBanner && (
        <div
          className="toast-container"
          role="status"
          aria-live="polite"
          aria-label="In-app reminder alert"
        >
          <div className="toast toast-info flex items-start gap-2.5 max-w-sm">
            <Bell size={15} className="mt-0.5 flex-shrink-0" style={{ color: "var(--brand-amber)" }} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                {liveBanner.title}
              </p>
              <p className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                {liveBanner.body}
              </p>
              {liveBanner.missedWhileAway && (
                <span
                  className="inline-block mt-1 mr-2 text-[10px] font-mono px-1.5 py-0.5 rounded border"
                  style={{
                    borderColor: "var(--border-amber)",
                    background: "var(--amber-glow)",
                    color: "var(--text-amber)",
                  }}
                >
                  Missed while you were away
                </span>
              )}
              {liveBanner.slug && (
                <Link
                  href={`/contests/${liveBanner.slug}`}
                  onClick={() => {
                    markInAppAlertRead(liveBanner.id);
                    setLiveBanner(null);
                  }}
                  className="text-[11px] font-semibold underline mt-1 inline-block"
                  style={{ color: "var(--accent-text)" }}
                >
                  Open contest &rarr;
                </Link>
              )}
            </div>
            <button
              type="button"
              className="btn-icon !w-6 !h-6 flex-shrink-0"
              onClick={() => setLiveBanner(null)}
              aria-label="Dismiss reminder alert"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
