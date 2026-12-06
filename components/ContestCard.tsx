"use client";

import { useEffect, useRef, useCallback } from "react";
import { Contest } from "@/app/types";
import {
  categorizeContest,
  isStartingSoon,
  formatDuration,
  formatTimeOnly,
  formatDateOnly,
  googleCalendarUrl,
  downloadICS,
} from "@/lib/utils";
import { useNow } from "@/lib/now";
import PlatformLogo from "./PlatformLogo";
import CountdownDisplay from "./CountdownDisplay";
import { CalendarPlus, Download, Bell, BellOff, ExternalLink, Check, Flag, Maximize2 } from "lucide-react";

interface ContestCardProps {
  contest: Contest;
  tz: string;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
  going: boolean;
  attended: boolean;
  onToggleGoing: (c: Contest) => void;
  onMarkAttended: (c: Contest) => void;
  onContestMode: (c: Contest) => void;
}

// ─── Desktop timetable row ─────────────────────────────────────────────────────
export function TimetableRow({
  contest,
  tz,
  notifScheduled,
  onScheduleNotif,
  going,
  attended,
  onToggleGoing,
  onMarkAttended,
  onContestMode,
}: ContestCardProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const nowMs = useNow();
  const effectiveNow = nowMs ?? contest.startMs - 1;
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);

  const section = categorizeContest(contest, tz, effectiveNow);
  const soon = nowMs !== null && isStartingSoon(contest, effectiveNow);
  const isLive = nowMs !== null && effectiveNow >= startMs && effectiveNow < endMs;
  const isOver = nowMs !== null && effectiveNow >= endMs;
  const isEstimated = contest.confidence === "estimated";

  // Cursor spotlight
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!mq.matches) return;
    const handler = (e: MouseEvent) => {
      const rect = row.getBoundingClientRect();
      row.style.setProperty("--mx", String(e.clientX - rect.left));
      row.style.setProperty("--my", String(e.clientY - rect.top));
    };
    row.addEventListener("mousemove", handler, { passive: true });
    return () => row.removeEventListener("mousemove", handler);
  }, []);

  const stateClass = isLive ? "state-live" : soon && section !== "long-running" ? "state-soon" : "";

  return (
    <div ref={rowRef} className={`contest-row ${stateClass}`} role="row">
      {/* Name + platform */}
      <div className="row-name px-0 py-1" role="cell">
        <PlatformLogo platform={contest.platform} size={28} />
        <div className="min-w-0">
          <span className="row-platform block" style={{ marginBottom: 1 }}>
            {contest.platform}
            {isEstimated && (
              <span className="badge-estimated ml-2">EST.</span>
            )}
          </span>
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            className="row-contest-name hover:text-[var(--amber)] transition-colors"
            title={contest.name}
          >
            {contest.name}
          </a>
        </div>
      </div>

      {/* Start time */}
      <div className="row-time" role="cell">
        <span className="block text-[var(--text-muted)] text-[11px] font-mono mb-0.5">
          {formatDateOnly(startMs, tz)}
        </span>
        {formatTimeOnly(startMs, tz)}
      </div>

      {/* Countdown */}
      <div className="row-countdown" role="cell">
        {isLive ? (
          <span className="flex items-center gap-2">
            <span className="live-dot" aria-hidden="true" />
            <CountdownDisplay targetMs={endMs} className="text-[var(--live-text)] text-sm" urgent={false} />
            <span className="text-[10px] text-[var(--live-text)]">left</span>
          </span>
        ) : (
          <CountdownDisplay targetMs={startMs} className="text-sm" />
        )}
      </div>

      {/* Duration */}
      <div className="row-duration" role="cell">
        {formatDuration(contest.durationSec)}
      </div>

      {/* Actions */}
      <div className="row-actions" role="cell">
        {/* Contest mode */}
        <button
          className="btn-icon"
          onClick={() => onContestMode(contest)}
          aria-label={`Contest mode for ${contest.name}`}
          title="Contest mode"
        >
          <Maximize2 size={13} />
        </button>

        {/* Going / Attended */}
        {isOver ? (
          <button
            className="btn-icon"
            onClick={() => onMarkAttended(contest)}
            aria-label={attended ? "Marked as attended" : "Mark as attended"}
            title={attended ? "Attended ✓" : "I attended"}
            style={attended ? { color: "var(--amber)", borderColor: "var(--amber)" } : {}}
          >
            <Check size={13} />
          </button>
        ) : (
          <button
            className="btn-icon"
            onClick={() => onToggleGoing(contest)}
            aria-label={going ? "Remove 'going'" : "Mark as going"}
            title={going ? "Going ✓" : "Going?"}
            style={going ? { color: "var(--live-text)", borderColor: "var(--live-border)" } : {}}
          >
            <Flag size={13} />
          </button>
        )}

        <a
          href={contest.url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-icon"
          aria-label={`Open ${contest.name} on ${contest.platform}`}
          title="Open contest"
        >
          <ExternalLink size={13} />
        </a>
        <button
          className="btn-icon"
          onClick={() => window.open(googleCalendarUrl(contest), "_blank", "noopener")}
          aria-label={`Add ${contest.name} to Google Calendar`}
          title="Add to Google Calendar"
        >
          <CalendarPlus size={13} />
        </button>
        <button
          className="btn-icon"
          onClick={() => downloadICS(contest)}
          aria-label={`Download .ics for ${contest.name}`}
          title="Download .ics"
        >
          <Download size={13} />
        </button>
        <button
          className="btn-icon"
          onClick={() => onScheduleNotif(contest)}
          aria-label={notifScheduled.has(contest.id) ? "Notification scheduled" : "Set browser notification"}
          title={notifScheduled.has(contest.id) ? "Notification scheduled" : "Set notification"}
          style={notifScheduled.has(contest.id) ? { color: "var(--amber)", borderColor: "var(--amber)" } : {}}
        >
          {notifScheduled.has(contest.id) ? <Bell size={13} /> : <BellOff size={13} />}
        </button>
      </div>
    </div>
  );
}

// ─── Mobile card ───────────────────────────────────────────────────────────────
export function MobileCard({
  contest,
  tz,
  notifScheduled,
  onScheduleNotif,
  going,
  attended,
  onToggleGoing,
  onMarkAttended,
  onContestMode,
}: ContestCardProps) {
  const nowMs = useNow();
  const effectiveNow = nowMs ?? contest.startMs - 1;
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);

  const section = categorizeContest(contest, tz, effectiveNow);
  const soon = nowMs !== null && isStartingSoon(contest, effectiveNow);
  const isLive = nowMs !== null && effectiveNow >= startMs && effectiveNow < endMs;
  const isOver = nowMs !== null && effectiveNow >= endMs;
  const isEstimated = contest.confidence === "estimated";

  const stateClass = isLive ? "state-live" : soon && section !== "long-running" ? "state-soon" : "";

  const handleToggleGoing = useCallback(() => onToggleGoing(contest), [onToggleGoing, contest]);
  const handleMarkAttended = useCallback(() => onMarkAttended(contest), [onMarkAttended, contest]);

  return (
    <div className={`contest-card-mobile ${stateClass}`}>
      {/* Header row */}
      <div className="flex items-center gap-2 mb-2">
        <PlatformLogo platform={contest.platform} size={28} />
        <span className="row-platform">{contest.platform}</span>
        {isEstimated && <span className="badge-estimated">EST.</span>}
        {isLive && (
          <span className="flex items-center gap-1.5 ml-auto">
            <span className="live-dot" aria-hidden="true" />
            <span className="text-[var(--live-text)] text-xs font-mono font-semibold">LIVE</span>
          </span>
        )}
        {soon && !isLive && (
          <span className="ml-auto text-[var(--text-amber)] text-[11px] font-mono font-semibold">SOON</span>
        )}
      </div>

      {/* Contest name */}
      <a
        href={contest.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--amber)] transition-colors mb-2 leading-snug font-heading"
        style={{ fontFamily: "var(--font-heading)" }}
      >
        {contest.name}
      </a>

      {/* Time + countdown row */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <span className="block text-[10px] text-[var(--text-muted)] font-mono mb-0.5">
            {formatDateOnly(startMs, tz)}
          </span>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            {formatTimeOnly(startMs, tz)}
          </span>
        </div>
        <div className="text-right">
          <span className="block text-[10px] text-[var(--text-muted)] font-mono mb-0.5">
            {isLive ? "ends in" : "starts in"}
          </span>
          <CountdownDisplay
            targetMs={isLive ? endMs : startMs}
            className="text-sm"
            urgent={isLive ? false : undefined}
          />
        </div>
      </div>

      {/* Duration */}
      <div className="flex items-center gap-1 mb-3">
        <span className="text-[10px] text-[var(--text-muted)] font-mono">Duration:</span>
        <span className="text-[11px] font-mono text-[var(--text-secondary)]">
          {formatDuration(contest.durationSec)}
        </span>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          className="btn-magnetic text-xs px-3 py-1.5"
          style={{ minHeight: 32 }}
          onClick={() => onContestMode(contest)}
          aria-label="Contest mode"
        >
          <Maximize2 size={12} />
          Focus
        </button>
        <a
          href={contest.url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-ghost text-xs px-2.5 py-1.5 touch-target"
          style={{ minHeight: 32 }}
          aria-label={`Open ${contest.name}`}
        >
          <ExternalLink size={12} />
          Open
        </a>
        <button
          className="btn-ghost text-xs px-2.5 py-1.5 touch-target"
          onClick={() => window.open(googleCalendarUrl(contest), "_blank", "noopener")}
          aria-label="Add to Google Calendar"
          style={{ minHeight: 32 }}
        >
          <CalendarPlus size={12} />
          Cal
        </button>
        <button
          className="btn-ghost text-xs px-2.5 py-1.5 touch-target"
          onClick={() => downloadICS(contest)}
          aria-label="Download .ics"
          style={{ minHeight: 32 }}
        >
          <Download size={12} />
          .ics
        </button>

        {/* Going / Attended */}
        {isOver ? (
          <button
            className="btn-icon touch-target"
            onClick={handleMarkAttended}
            aria-label={attended ? "Attended" : "Mark as attended"}
            style={{
              minHeight: 32,
              ...(attended ? { color: "var(--amber)", borderColor: "var(--amber)" } : {}),
            }}
          >
            <Check size={14} />
          </button>
        ) : (
          <button
            className="btn-icon touch-target"
            onClick={handleToggleGoing}
            aria-label={going ? "Remove going" : "I'm going"}
            style={{
              minHeight: 32,
              ...(going ? { color: "var(--live-text)", borderColor: "var(--live-border)" } : {}),
            }}
          >
            <Flag size={14} />
          </button>
        )}

        <button
          className="btn-icon ml-auto touch-target"
          onClick={() => onScheduleNotif(contest)}
          aria-label={notifScheduled.has(contest.id) ? "Notification scheduled" : "Set notification"}
          style={notifScheduled.has(contest.id) ? { color: "var(--amber)", borderColor: "var(--amber)" } : {}}
        >
          {notifScheduled.has(contest.id) ? <Bell size={14} /> : <BellOff size={14} />}
        </button>
      </div>
    </div>
  );
}

// ─── Exported: both views ─────────────────────────────────────────────────────
export default function ContestCard(props: ContestCardProps) {
  return (
    <>
      <div className="timetable-view">
        <TimetableRow {...props} />
      </div>
      <div className="mobile-view">
        <MobileCard {...props} />
      </div>
    </>
  );
}
