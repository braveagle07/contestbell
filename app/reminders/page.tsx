"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CalendarPlus,
  Download,
  Info,
  Smartphone,
  Trash2,
} from "lucide-react";
import { contestToSlug } from "@/lib/contest-slug";
import {
  REMINDER_CHIP_OFFSETS,
  REMINDER_OFFSET_LABELS,
  REMINDER_OFFSET_SHORT,
  type ReminderLeadOffset,
} from "@/lib/prefs";
import { detectPushSupport, subscribeBrowserToWebPush } from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { downloadICS, formatDisplayTime, formatDuration, googleCalendarUrl } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import CountdownDisplay from "@/components/CountdownDisplay";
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
    scheduleNotification,
  } = useClientPrefs();
  const auth = useAuth();

  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [pushLoading, setPushLoading] = useState(false);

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
      setPushStatusMsg("Sign in with Google first to save your Web Push device subscription.");
      return;
    }
    setPushLoading(true);
    const result = await subscribeBrowserToWebPush();
    setPushLoading(false);
    if (result.ok) {
      await auth.refreshCloudState();
      setPushStatusMsg("Web Push enabled for this device.");
    } else {
      setPushStatusMsg(result.error);
    }
  };

  const handleDisableWebPush = async () => {
    setPushStatusMsg(null);
    setPushLoading(true);
    await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) }).catch(() => null);
    await auth.refreshCloudState();
    setPushLoading(false);
    setPushStatusMsg("Web Push subscriptions cleared for your account.");
  };

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <div className="mb-6">
        <h1 className="h1 mb-1">My Reminders</h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Configure default lead times (24h, 1h, 15m, at start), manage scheduled alerts,
          and inspect your notification delivery log. Estimated (EST.) contests never notify.
        </p>
      </div>

      {/* Default Reminder Offsets & Web Push Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <section className="detail-stat-card" aria-label="Default reminder offsets">
          <span className="detail-stat-label mb-2">Default lead-time offsets</span>
          <p className="text-xs mb-3" style={{ color: "var(--text-muted)" }}>
            Applied automatically whenever you click Remind me on a confirmed contest.
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Default lead-time toggles">
            {REMINDER_CHIP_OFFSETS.map((offset) => {
              const active = mounted && defaultOffsets.includes(offset);
              return (
                <button
                  key={offset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleDefaultOffset(offset)}
                  className={`chip ${active ? "active" : ""}`}
                >
                  <span>{REMINDER_OFFSET_LABELS[offset]}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="detail-stat-card" aria-label="Background Web Push notifications">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="detail-stat-label !mb-0 inline-flex items-center gap-1.5">
              <BellRing size={12} aria-hidden="true" />
              <span>Background Web Push</span>
            </span>
            {auth.user && (
              <span className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                {auth.pushEndpointCount} device(s)
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed mb-3" style={{ color: "var(--text-secondary)" }}>
            Background notifications require a Service Worker + VAPID keys. In-tab alerts fire only
            while a ContestBell tab is open; Calendar &amp; .ics work offline everywhere.
          </p>

          <div
            className="text-xs p-2.5 rounded mb-3 flex gap-2 items-start"
            style={{
              background: "var(--bg-overlay)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <Smartphone size={14} className="mt-0.5 flex-shrink-0" style={{ color: "var(--brand-amber)" }} />
            <span>
              <strong style={{ color: "var(--text-primary)" }}>iOS Safari note:</strong> Web Push on
              iPhone/iPad works only after installing ContestBell via{" "}
              <strong>Share &rarr; Add to Home Screen</strong> and opening it from your Home Screen.
            </span>
          </div>

          {pushStatusMsg && (
            <p className="text-xs font-mono mb-3" role="status" style={{ color: "var(--accent-text)" }}>
              {pushStatusMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              className="btn-primary !text-xs"
              disabled={pushLoading || (mounted && !pushSupport.vapidConfigured && !auth.user)}
              onClick={() => void handleEnableWebPush()}
            >
              <BellRing size={13} aria-hidden="true" />
              <span>{pushLoading ? "Configuring..." : "Enable Web Push on this device"}</span>
            </button>
            {auth.user && auth.pushEndpointCount > 0 && (
              <button
                type="button"
                className="btn-ghost !text-xs"
                disabled={pushLoading}
                onClick={() => void handleDisableWebPush()}
              >
                Disable push
              </button>
            )}
          </div>

          {mounted && !pushSupport.vapidConfigured && (
            <p className="text-[11px] font-mono mt-2" style={{ color: "var(--text-muted)" }}>
              VAPID keys not set in .env.local yet — see docs/AUTH_SETUP.md.
            </p>
          )}
        </section>
      </div>

      {/* Scheduled Reminders List */}
      <section className="mb-8" aria-label="Scheduled contest reminders">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="h2">Scheduled Contests</h2>
          <span className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
            {mounted ? remindedContests.length : 0} active
          </span>
        </div>

        {!mounted ? null : remindedContests.length === 0 ? (
          <div className="detail-stat-card text-center py-10">
            <Bell size={24} className="mx-auto mb-3 opacity-60" style={{ color: "var(--accent-text)" }} />
            <p className="text-sm font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
              No reminders scheduled yet
            </p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Click Remind me on any confirmed contest to schedule 24h, 1h, 15m, and start-time alerts.
            </p>
            <Link href="/" className="btn-primary">
              Browse upcoming contests
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {remindedContests.map((c) => {
              const offsets = getContestOffsets(c.id);
              return (
                <div
                  key={c.id}
                  className="detail-stat-card flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlatformLogo platform={c.platform} size={28} />
                      <div className="min-w-0">
                        <Link
                          href={`/contests/${contestToSlug(c)}`}
                          className="text-sm font-semibold hover:underline block truncate"
                          style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                        >
                          {c.name}
                        </Link>
                        <p className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
                          {c.platform} &middot; {formatDisplayTime(c.startMs, timezone)} &middot;{" "}
                          {formatDuration(c.durationSec)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <CountdownDisplay targetMs={c.startMs} className="text-xs font-semibold mr-2" />
                      <button
                        type="button"
                        className="btn-ghost !text-xs"
                        onClick={() => window.open(googleCalendarUrl(c), "_blank", "noopener")}
                      >
                        <CalendarPlus size={12} />
                        <span>Calendar</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !text-xs"
                        onClick={() => downloadICS(c)}
                      >
                        <Download size={12} />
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

                  {/* Per-contest offset pills (24h, 1h, 15m, at start) */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <span className="text-[11px] font-mono mr-1" style={{ color: "var(--text-muted)" }}>
                      Offsets:
                    </span>
                    {REMINDER_CHIP_OFFSETS.map((off) => {
                      const active = offsets.includes(off);
                      return (
                        <button
                          key={off}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void toggleContestOffset(c, off)}
                          className={`chip !min-h-[26px] !px-2.5 !py-0.5 text-[11px] font-mono ${
                            active ? "active" : ""
                          }`}
                        >
                          {REMINDER_OFFSET_SHORT[off]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Delivery Log */}
      <section aria-label="Notification delivery log">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="h2">Delivery Log</h2>
          <span className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
            {auth.user ? "Cloud log (notification_log)" : "Local browser log"}
          </span>
        </div>

        {!mounted || notificationLog.length === 0 ? (
          <div className="detail-stat-card flex items-start gap-2.5 py-6">
            <Info size={14} className="mt-0.5 flex-shrink-0" style={{ color: "var(--text-muted)" }} />
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              No reminders have fired yet. Once a scheduled alert triggers (browser notification or
              background Web Push), its status and timestamp in your timezone appear here cleanly with
              no duplicate deliveries.
            </p>
          </div>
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
                  <th className="py-2.5 px-3">Contest</th>
                  <th className="py-2.5 px-3">Offset</th>
                  <th className="py-2.5 px-3">Channel</th>
                  <th className="py-2.5 px-3">Delivered</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {notificationLog.map((entry) => (
                  <tr
                    key={entry.id}
                    style={{ borderBottom: "1px solid var(--border)" }}
                  >
                    <td className="py-2.5 px-3 font-medium" style={{ color: "var(--text-primary)" }}>
                      {entry.contestName}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{REMINDER_OFFSET_SHORT[entry.offsetKey]}</td>
                    <td className="py-2.5 px-3 font-mono" style={{ color: "var(--text-secondary)" }}>
                      {entry.channel}
                    </td>
                    <td className="py-2.5 px-3 font-mono" style={{ color: "var(--text-muted)" }}>
                      {entry.deliveredAtMs ? formatDisplayTime(entry.deliveredAtMs, timezone) : "—"}
                    </td>
                    <td className="py-2.5 px-3 font-mono uppercase">{entry.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
