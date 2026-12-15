"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Bell,
  BellRing,
  CalendarPlus,
  Check,
  ChevronDown,
  Download,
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
  sendTestBrowserNotification,
} from "@/lib/notifications";
import { detectPushSupport, subscribeBrowserToWebPush } from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { downloadICS, formatDisplayTime, formatDuration, googleCalendarUrl } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import CountdownDisplay from "@/components/CountdownDisplay";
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
    scheduleNotification,
  } = useClientPrefs();
  const auth = useAuth();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [pushLoading, setPushLoading] = useState(false);
  const [testNotifMsg, setTestNotifMsg] = useState<string | null>(null);
  const [permState, setPermState] = useState<NotificationPermission | "unsupported" | "unknown">("unknown");

  const resolvedPerm =
    permState !== "unknown"
      ? permState
      : mounted
        ? getBrowserNotificationPermission()
        : "default";

  const handleSendTestNotification = async () => {
    setTestNotifMsg(null);
    const res = await sendTestBrowserNotification(timezone);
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
      await auth.refreshCloudState();
      setPushStatusMsg("Background notifications enabled for this device.");
    } else {
      setPushStatusMsg(result.error);
    }
  };

  const handleDisableWebPush = async () => {
    setPushStatusMsg(null);
    setPushLoading(true);
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).catch(() => null);
    await auth.refreshCloudState();
    setPushLoading(false);
    setPushStatusMsg("Device notifications turned off.");
  };

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="My Reminders"
        description="Reminders notify only while ContestBell is open in a browser tab. Estimated contests never notify; Calendar and .ics exports always work."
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
                            className="text-sm font-semibold hover:underline block"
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

          <section className="detail-stat-card" aria-label="Browser and phone notifications">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="h2 inline-flex items-center gap-1.5">
                <BellRing size={13} aria-hidden="true" />
                <span>Browser &amp; phone alerts</span>
              </h2>
              {auth.user && auth.pushEndpointCount > 0 && (
                <span className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                  {auth.pushEndpointCount} device(s)
                </span>
              )}
            </div>

            <p className="text-xs leading-relaxed mb-3" style={{ color: "var(--text-secondary)" }}>
              In-tab reminders only fire while ContestBell is open. Calendar downloads (.ics) always
              work offline even when your browser is closed.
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
              <p className="text-xs font-mono mb-3" role="status" style={{ color: "var(--accent-text)" }}>
                {pushStatusMsg}
              </p>
            )}

            <div className="flex flex-wrap gap-2 items-center mb-4">
              {mounted && !pushSupport.vapidConfigured ? (
                <button
                  type="button"
                  disabled
                  className="btn-ghost opacity-65 cursor-not-allowed !text-xs"
                  aria-label="Background alerts (tab closed) — coming soon"
                >
                  <BellRing size={13} aria-hidden="true" />
                  <span>Background alerts (tab closed) — Coming soon</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary !text-xs"
                  disabled={pushLoading || !mounted}
                  onClick={() => void handleEnableWebPush()}
                >
                  <BellRing size={13} aria-hidden="true" />
                  <span>{pushLoading ? "Turning on..." : "Enable background alerts"}</span>
                </button>
              )}

              {auth.user && auth.pushEndpointCount > 0 && (
                <button
                  type="button"
                  className="btn-ghost !text-xs"
                  disabled={pushLoading}
                  onClick={() => void handleDisableWebPush()}
                >
                  Turn off
                </button>
              )}
            </div>

            {/* Collapsible iPhone/iPad disclosure */}
            <details className="text-xs" style={{ color: "var(--text-muted)" }}>
              <summary className="cursor-pointer inline-flex items-center gap-1 font-medium hover:underline select-none" style={{ color: "var(--text-secondary)" }}>
                <ChevronDown size={12} aria-hidden="true" />
                <span>Using iPhone/iPad?</span>
              </summary>
              <p className="mt-2 pl-4 leading-relaxed">
                Web notifications on iOS Safari require tapping <strong>Share &rarr; Add to Home Screen</strong>{" "}
                and opening ContestBell from your Home Screen icon.
              </p>
            </details>
          </section>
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
    </AppShell>
  );
}
