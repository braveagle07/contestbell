"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CalendarPlus,
  Check,
  ChevronDown,
  Download,
  LogIn,
  Pencil,
  Trash2,
} from "lucide-react";
import { contestToSlug } from "@/lib/contest-slug";
import {
  REMINDER_CHIP_OFFSETS,
  REMINDER_OFFSET_LABELS,
  REMINDER_OFFSET_SHORT,
  type ReminderLeadOffset,
} from "@/lib/prefs";
import {
  getBrowserNotificationPermission,
  getNotificationStatusState,
  sendTestBrowserNotification,
} from "@/lib/notifications";
import {
  detectPushSupport,
  hasActivePushSubscription,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
} from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { downloadICS, formatDisplayTime, formatDuration, googleCalendarUrl } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import BackgroundAlertsPrompt from "@/components/BackgroundAlertsPrompt";
import CountdownDisplay from "@/components/CountdownDisplay";
import NotificationHealthPanel from "@/components/NotificationHealthPanel";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import PlatformLogo from "@/components/PlatformLogo";

export default function RemindersPage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } =
    useContestData();
  const {
    timezone,
    notifScheduled,
    defaultOffsets,
    setDefaultOffsets,
    getContestOffsets,
    toggleContestOffset,
    notificationLog,
    soundOn,
    scheduleNotification,
  } = useClientPrefs();
  const auth = useAuth();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [pushLoading, setPushLoading] = useState(false);
  const [hasLocalPushSub, setHasLocalPushSub] = useState(false);
  const [testNotifMsg, setTestNotifMsg] = useState<string | null>(null);
  const [permState, setPermState] = useState<NotificationPermission | "unsupported" | "unknown">("unknown");

  useEffect(() => {
    if (!auth.user) return;
    let active = true;
    void hasActivePushSubscription().then((subActive) => {
      if (active) setHasLocalPushSub(subActive);
    });
    return () => {
      active = false;
    };
  }, [auth.user]);

  const effectiveHasLocalPushSub = Boolean(auth.user) && hasLocalPushSub;

  const resolvedPerm =
    permState !== "unknown"
      ? permState
      : mounted
        ? getBrowserNotificationPermission()
        : "default";

  const handleSendTestNotification = async () => {
    setTestNotifMsg(null);
    if (!auth.user) return;
    const res = await sendTestBrowserNotification(timezone, { soundOn });
    setPermState(res.permission);
    setTestNotifMsg(res.message);
  };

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
  const pushSupport = JSON.parse(pushSupportJson) as ReturnType<typeof detectPushSupport>;

  const remindedContests = activeContests.filter((c) => notifScheduled.has(c.id));

  const toggleDefaultOffset = (offset: ReminderLeadOffset) => {
    const next = defaultOffsets.includes(offset)
      ? defaultOffsets.filter((o) => o !== offset)
      : [...defaultOffsets, offset];
    if (next.length === 0) return;
    setDefaultOffsets(next);
  };

  const handleEnableWebPush = async () => {
    setPushStatusMsg(null);
    if (!auth.user) {
      setPushStatusMsg("Sign in with Google first to save your notification device.");
      return;
    }
    setPushLoading(true);
    const result = await subscribeBrowserToWebPush();
    setPushLoading(false);
    if (result.ok) {
      setHasLocalPushSub(true);
      setPermState("granted");
      await auth.refreshCloudState();
      setPushStatusMsg("Background notifications are on for this device.");
    } else {
      const nextPerm = getBrowserNotificationPermission();
      setPermState(nextPerm);
      setPushStatusMsg(result.error);
    }
  };

  const handleDisableWebPush = async () => {
    setPushStatusMsg(null);
    setPushLoading(true);
    await unsubscribeBrowserFromWebPush();
    setHasLocalPushSub(false);
    await auth.refreshCloudState();
    setPushLoading(false);
    setPushStatusMsg("Background notifications turned off for this device.");
  };

  const backgroundPushState:
    | "not_configured"
    | "unsupported"
    | "blocked"
    | "signed_out"
    | "on"
    | "off" = !mounted || !pushSupport.vapidConfigured
    ? "not_configured"
    : !pushSupport.supported || pushSupport.needsIosHomeScreenInstall
      ? "unsupported"
      : resolvedPerm === "denied"
        ? "blocked"
        : !auth.user
          ? "signed_out"
          : effectiveHasLocalPushSub || auth.pushEndpointCount > 0
            ? "on"
            : "off";

  const notifStatus = getNotificationStatusState({
    permission: resolvedPerm,
    supported: pushSupport.supported,
    needsIosHomeScreenInstall: pushSupport.needsIosHomeScreenInstall,
    vapidConfigured: pushSupport.vapidConfigured,
    hasSubscription: effectiveHasLocalPushSub || auth.pushEndpointCount > 0,
  });

  const backgroundPushBadge = mounted ? notifStatus.state : "Off";

  const isSignedIn = Boolean(auth.user);

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="My Reminders"
        description="Sign in to get reminders. In-tab alerts work while ContestBell is open; turn on Background alerts to be notified even when the tab is closed. Calendar and .ics exports work for everyone."
      />

      {!mounted ? null : !isSignedIn ? (
        <div className="max-w-2xl space-y-6">
          <section
            className="detail-stat-card space-y-4"
            aria-label="Sign in to get reminders"
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 border"
                style={{
                  background: "var(--accent-glow)",
                  borderColor: "var(--border-accent)",
                  color: "var(--accent-text)",
                }}
              >
                <Bell size={18} aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="h2">Sign in with Google to get reminders</h2>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Save scheduled reminders per contest, choose alert lead times (24h, 1h, 15m, or at start),
                  and enable in-tab or background alerts across devices.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn-primary"
                onClick={() => void auth.signInWithGoogle("/reminders")}
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
              <Link href="/" className="btn-ghost">
                Browse contests
              </Link>
            </div>
          </section>

          <section
            className="detail-stat-card space-y-2"
            aria-label="Calendar and .ics exports"
          >
            <h2 className="h2">Calendar and .ics exports work without an account</h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
              You can still add any contest to Google Calendar or download a standard .ics calendar file
              with built-in alarms directly from the dashboard, contest rows, and contest detail pages.
            </p>
          </section>
        </div>
      ) : (
        <>
          <BackgroundAlertsPrompt
            mode="inline"
            hasLocalSub={effectiveHasLocalPushSub}
            onEnabled={() => {
              setHasLocalPushSub(true);
              setPermState("granted");
              setPushStatusMsg("Background notifications are on for this device.");
            }}
          />

          {/* Two columns on desktop (~65% left / ~35% right), single column on mobile */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.85fr_1fr] gap-6 items-start">
        {/* LEFT COLUMN: Scheduled contests */}
        <section aria-label="Scheduled contests">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="h2">Scheduled contests</h2>
            <span className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
              {mounted ? remindedContests.length : 0} active
            </span>
          </div>

          {!mounted ? null : remindedContests.length === 0 ? (
            <div className="detail-stat-card text-center py-10 px-6">
              <Bell size={22} className="mx-auto mb-3 opacity-60" style={{ color: "var(--accent-text)" }} />
              <p className="text-sm font-semibold mb-1.5" style={{ color: "var(--text-primary)" }}>
                No scheduled reminders yet
              </p>
              <p className="text-xs mb-5" style={{ color: "var(--text-muted)" }}>
                Click Remind me on any confirmed contest to track alerts here.
              </p>
              <Link href="/" className="btn-primary">
                Browse contests
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {remindedContests.map((c) => {
                const chosenTimes = getContestOffsets(c.id);
                const isEditing = editingId === c.id;
                return (
                  <div key={c.id} className="detail-stat-card flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <PlatformLogo platform={c.platform} size={28} />
                        <div className="min-w-0">
                          <Link
                            href={`/contests/${contestToSlug(c)}`}
                            className="text-sm font-semibold hover:underline block line-clamp-2"
                            title={c.name}
                            style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                          >
                            {c.name}
                          </Link>
                          <p className="text-xs font-mono mt-0.5" style={{ color: "var(--text-muted)" }}>
                            {c.platform} &middot; {formatDisplayTime(c.startMs, timezone)} &middot;{" "}
                            {formatDuration(c.durationSec)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                        <CountdownDisplay targetMs={c.startMs} className="text-xs font-semibold mr-1" />
                        <button
                          type="button"
                          className="btn-ghost !text-xs"
                          onClick={() => setEditingId(isEditing ? null : c.id)}
                          aria-expanded={isEditing}
                          aria-label={`Edit reminder times for ${c.name}`}
                        >
                          <Pencil size={12} aria-hidden="true" />
                          <span>{isEditing ? "Done" : "Edit"}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-ghost !text-xs"
                          onClick={() => window.open(googleCalendarUrl(c), "_blank", "noopener")}
                        >
                          <CalendarPlus size={12} aria-hidden="true" />
                          <span>Calendar</span>
                        </button>
                        <button
                          type="button"
                          className="btn-ghost !text-xs"
                          onClick={() => downloadICS(c)}
                        >
                          <Download size={12} aria-hidden="true" />
                          <span>.ics</span>
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => void scheduleNotification(c)}
                          aria-label={`Remove reminder for ${c.name}`}
                          title="Remove reminder"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Chosen times as compact tags OR inline editor */}
                    <div
                      className="flex items-center gap-1.5 flex-wrap pt-3"
                      style={{ borderTop: "1px solid var(--border)" }}
                    >
                      {!isEditing ? (
                        <>
                          <span className="text-[11px] font-mono mr-1" style={{ color: "var(--text-muted)" }}>
                            Remind me before:
                          </span>
                          {chosenTimes.map((t) => (
                            <span
                              key={t}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono"
                              style={{
                                background: "var(--accent-glow)",
                                border: "1px solid var(--border-accent)",
                                color: "var(--accent-text)",
                              }}
                            >
                              {REMINDER_OFFSET_SHORT[t]}
                            </span>
                          ))}
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Remind me before options">
                          <span className="text-[11px] font-mono mr-1" style={{ color: "var(--text-muted)" }}>
                            Remind me before:
                          </span>
                          {REMINDER_CHIP_OFFSETS.map((off) => {
                            const active = chosenTimes.includes(off);
                            return (
                              <button
                                key={off}
                                type="button"
                                aria-pressed={active}
                                onClick={() => void toggleContestOffset(c, off)}
                                className="chip !min-h-[28px] !px-2.5 !py-1 text-[11px] font-mono"
                                style={
                                  active
                                    ? {
                                        background: "var(--accent-primary)",
                                        borderColor: "var(--accent-primary)",
                                        color: "var(--accent-ink)",
                                        fontWeight: 600,
                                      }
                                    : undefined
                                }
                              >
                                {active && <Check size={11} aria-hidden="true" />}
                                <span>{REMINDER_OFFSET_LABELS[off]}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Default reminders + Browser / Phone notifications */}
        <div className="flex flex-col gap-6">
          <section className="detail-stat-card" aria-label="Default reminders">
            <h2 className="h2 mb-2">Default reminders</h2>
            <p className="text-xs mb-4 leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Remind me before:
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Default remind me before toggles">
              {REMINDER_CHIP_OFFSETS.map((offset) => {
                const active = mounted && defaultOffsets.includes(offset);
                return (
                  <button
                    key={offset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleDefaultOffset(offset)}
                    className="chip"
                    style={
                      active
                        ? {
                            background: "var(--accent-primary)",
                            borderColor: "var(--accent-primary)",
                            color: "var(--accent-ink)",
                            fontWeight: 600,
                          }
                        : undefined
                    }
                  >
                    {active && <Check size={12} aria-hidden="true" />}
                    <span>{REMINDER_OFFSET_LABELS[offset]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section
            className="detail-stat-card"
            aria-label="Browser and phone notifications"
            data-push-configured={pushSupport.vapidConfigured ? "true" : "false"}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="h2 inline-flex items-center gap-1.5">
                <BellRing size={13} aria-hidden="true" />
                <span>Browser &amp; phone alerts</span>
              </h2>
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap"
                data-testid="reminders-notif-status"
                style={{
                  borderColor: backgroundPushState === "on" ? "var(--live-border)" : "var(--border)",
                  background: backgroundPushState === "on" ? "var(--live-bg)" : "var(--bg-overlay)",
                  color:
                    backgroundPushState === "on"
                      ? "var(--live-text)"
                      : backgroundPushState === "blocked"
                        ? "var(--danger-text, #E5646B)"
                        : "var(--text-muted)",
                }}
              >
                {backgroundPushBadge}
                {backgroundPushState === "on" && auth.pushEndpointCount > 0
                  ? ` · ${auth.pushEndpointCount} device${auth.pushEndpointCount > 1 ? "s" : ""}`
                  : ""}
              </span>
            </div>

            <p className="text-xs leading-relaxed mb-3" style={{ color: "var(--text-secondary)" }}>
              Works when your browser is running, even with ContestBell closed. iPhone: add to Home
              Screen first. Calendar downloads (.ics) always work offline everywhere.
            </p>

            <div className="mb-4 p-2.5 rounded-md border text-xs" style={{ borderColor: "var(--border)", background: "var(--bg-overlay)" }}>
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <span style={{ color: "var(--text-secondary)" }}>
                  Browser notifications:{" "}
                  <strong style={{ color: "var(--text-primary)" }}>
                    {resolvedPerm === "granted"
                      ? "Allowed"
                      : resolvedPerm === "denied"
                        ? "Blocked in browser settings"
                        : resolvedPerm === "unsupported"
                          ? "Unsupported"
                          : "Ask on action"}
                  </strong>
                </span>
                <button
                  type="button"
                  className="btn-ghost !text-xs"
                  onClick={() => void handleSendTestNotification()}
                >
                  <BellRing size={12} aria-hidden="true" />
                  <span>Send test notification</span>
                </button>
              </div>
              {testNotifMsg && (
                <p
                  role="status"
                  className="text-xs font-medium"
                  style={{ color: resolvedPerm === "denied" ? "var(--danger-text, #E5646B)" : "var(--accent-text)" }}
                >
                  {testNotifMsg}
                </p>
              )}
            </div>

            {pushStatusMsg && (
              <p className="text-xs mb-3 font-medium" role="status" style={{ color: "var(--accent-text)" }}>
                {pushStatusMsg}
              </p>
            )}

            <div className="flex flex-wrap gap-2 items-center mb-4">
              {backgroundPushState === "not_configured" && (
                <button
                  type="button"
                  disabled
                  className="btn-ghost opacity-70 cursor-not-allowed !text-xs"
                  aria-label="Background alerts not configured"
                >
                  <BellRing size={13} aria-hidden="true" />
                  <span>Not configured</span>
                </button>
              )}

              {backgroundPushState === "unsupported" && pushSupport.needsIosHomeScreenInstall && (
                <div
                  className="w-full p-3 rounded-md border text-xs space-y-1.5"
                  style={{ borderColor: "var(--border)", background: "var(--bg-overlay)", color: "var(--text-secondary)" }}
                >
                  <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
                    Add ContestBell to your Home Screen
                  </p>
                  <ol className="pl-4 list-decimal space-y-1 leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    <li>Tap <strong>Share</strong> in Safari, then choose <strong>Add to Home Screen</strong>.</li>
                    <li>Open <strong>ContestBell</strong> from your Home Screen icon.</li>
                    <li>Return here and tap <strong>Enable alerts</strong>.</li>
                  </ol>
                </div>
              )}

              {backgroundPushState === "unsupported" && !pushSupport.needsIosHomeScreenInstall && (
                <button
                  type="button"
                  disabled
                  className="btn-ghost opacity-70 cursor-not-allowed !text-xs"
                  aria-label="Background alerts unsupported in this browser"
                >
                  <BellRing size={13} aria-hidden="true" />
                  <span>Unsupported in this browser</span>
                </button>
              )}

              {backgroundPushState === "blocked" && (
                <p className="text-xs font-medium leading-relaxed" style={{ color: "var(--danger-text, #E5646B)" }}>
                  How to unblock: Click the lock or site-settings icon in your browser&apos;s address bar, allow Notifications for this site, then reload.
                </p>
              )}

              {backgroundPushState === "signed_out" && (
                <button
                  type="button"
                  className="btn-primary !text-xs"
                  onClick={() => void auth.signInWithGoogle("/reminders")}
                >
                  <LogIn size={13} aria-hidden="true" />
                  <span>Sign in with Google to enable</span>
                </button>
              )}

              {backgroundPushState === "off" && (
                <button
                  type="button"
                  className="btn-primary !text-xs"
                  disabled={pushLoading}
                  onClick={() => void handleEnableWebPush()}
                >
                  <BellRing size={13} aria-hidden="true" />
                  <span>{pushLoading ? "Turning on..." : "Enable alerts"}</span>
                </button>
              )}

              {backgroundPushState === "on" && (
                <button
                  type="button"
                  className="btn-ghost !text-xs"
                  disabled={pushLoading}
                  onClick={() => void handleDisableWebPush()}
                >
                  <span>{pushLoading ? "Turning off..." : "Turn off"}</span>
                </button>
              )}
            </div>

            {/* Collapsible iPhone/iPad Home Screen install steps */}
            <details className="text-xs" style={{ color: "var(--text-muted)" }}>
              <summary className="cursor-pointer inline-flex items-center gap-1 font-medium hover:underline select-none" style={{ color: "var(--text-secondary)" }}>
                <ChevronDown size={12} aria-hidden="true" />
                <span>Using iPhone/iPad?</span>
              </summary>
              <ol className="mt-2 pl-5 list-decimal space-y-1 leading-relaxed">
                <li>Open ContestBell in <strong>Safari</strong> (iOS 16.4 or newer).</li>
                <li>Tap the <strong>Share</strong> button, then tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>.</li>
                <li>Close Safari and launch <strong>ContestBell</strong> from your Home Screen icon.</li>
                <li>Open <strong>My Reminders</strong> here and tap <strong>Enable alerts</strong>.</li>
              </ol>
            </details>
          </section>

          <NotificationHealthPanel timezone={timezone} />
        </div>
      </div>

      {/* Delivery Log (32px section spacing below) */}
      <Section title="Delivery log" ariaLabel="Notification delivery log">
        {!mounted || notificationLog.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No reminders delivered yet.
          </p>
        ) : (
          <div className="detail-stat-card !p-0 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className="font-mono uppercase"
                  style={{
                    color: "var(--text-muted)",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Contest</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {notificationLog.map((entry) => (
                  <tr
                    key={entry.id}
                    style={{ borderBottom: "1px solid var(--border)" }}
                  >
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                      {entry.deliveredAtMs ? formatDisplayTime(entry.deliveredAtMs, timezone) : "—"}
                    </td>
                    <td className="py-2.5 px-4 font-medium" style={{ color: "var(--text-primary)" }}>
                      {entry.contestName}
                      <span className="ml-2 text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                        ({REMINDER_OFFSET_SHORT[entry.offsetKey]})
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono uppercase">{entry.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
        </>
      )}
    </AppShell>
  );
}
