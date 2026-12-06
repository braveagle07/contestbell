"use client";

import Link from "next/link";
import { Bell, CalendarPlus, Download, Info, Trash2 } from "lucide-react";
import { contestToSlug } from "@/lib/contest-slug";
import { localPrefs } from "@/lib/prefs";
import { notifyUiPrefs, useClientPrefs, useContestData } from "@/lib/use-contests";
import { downloadICS, formatDisplayTime, formatDuration, googleCalendarUrl } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import CountdownDisplay from "@/components/CountdownDisplay";
import PlatformLogo from "@/components/PlatformLogo";

export default function RemindersPage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } =
    useContestData();
  const { timezone, notifScheduled } = useClientPrefs();

  const remindedContests = activeContests.filter((c) => notifScheduled.has(c.id));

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
          Local scheduled contest alerts. Estimated (`EST.`) contests never trigger notifications.
        </p>
      </div>

      <div
        className="notif-disclaimer flex gap-2.5 items-start mb-6"
        role="note"
      >
        <Info size={14} className="flex-shrink-0 mt-0.5" style={{ color: "var(--text-muted)" }} />
        <p className="text-xs leading-relaxed">
          Currently in local browser mode: browser reminders only fire while a ContestBell tab is open.
          Persistent cross-device push notifications arrive in Run 2. For guaranteed device alerts right now, export a Google Calendar event or `.ics` file.
        </p>
      </div>

      {!mounted ? null : remindedContests.length === 0 ? (
        <div className="detail-stat-card text-center py-12">
          <Bell size={24} className="mx-auto mb-3 opacity-60" style={{ color: "var(--accent-text)" }} />
          <p className="text-sm font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
            No reminders scheduled yet
          </p>
          <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
            Click Remind on any confirmed contest on the dashboard to add it here.
          </p>
          <Link href="/" className="btn-primary">
            Browse upcoming contests
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {remindedContests.map((c) => (
            <div
              key={c.id}
              className="detail-stat-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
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
                  onClick={() => {
                    localPrefs.removeReminder(c.id);
                    notifyUiPrefs();
                  }}
                  aria-label={`Remove reminder for ${c.name}`}
                  title="Remove reminder"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
