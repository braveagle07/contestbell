"use client";

import { ViewTransition, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Download,
  ExternalLink,
  Maximize2,
  MoreHorizontal,
  Star,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Contest } from "@/app/types";
import { contestToSlug } from "@/lib/contest-slug";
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
import PortalModalSheet from "./PortalModalSheet";
import CountdownDisplay from "./CountdownDisplay";
import ReminderControl from "./ReminderControl";

export interface ContestCardProps {
  contest: Contest;
  tz: string;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (c: Contest) => void;
  isMuted?: boolean;
  onToggleMute?: (c: Contest) => void;
  highlightedContestId?: string | null;
  onHoverContest?: (id: string | null) => void;
  onContestMode: (c: Contest) => void;
}

function RowOverflowMenu({
  contest,
  isMuted,
  onToggleMute,
}: {
  contest: Contest;
  isMuted?: boolean;
  onToggleMute?: (c: Contest) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className="relative"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="btn-icon"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`More actions for ${contest.name}`}
        title="More actions"
      >
        <MoreHorizontal size={13} />
      </button>

      <PortalModalSheet
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={`Extra actions for ${contest.name}`}
      >
        <div className="space-y-3" role="menu" aria-label={`Extra actions for ${contest.name}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p
                className="text-sm font-semibold truncate"
                style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
              >
                {contest.name}
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                {contest.platform}
              </p>
            </div>
            <button
              type="button"
              className="btn-icon !w-8 !h-8 flex-shrink-0"
              onClick={() => setOpen(false)}
              aria-label="Close actions menu"
            >
              <X size={14} />
            </button>
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              role="menuitem"
              className="row-overflow-item !min-h-[42px] !text-sm !px-3 border border-[var(--border)]"
              onClick={() => {
                window.open(googleCalendarUrl(contest), "_blank", "noopener");
                setOpen(false);
              }}
            >
              <CalendarPlus size={15} aria-hidden="true" />
              <span>Add to Calendar</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="row-overflow-item !min-h-[42px] !text-sm !px-3 border border-[var(--border)]"
              onClick={() => {
                downloadICS(contest);
                setOpen(false);
              }}
            >
              <Download size={15} aria-hidden="true" />
              <span>Download .ics</span>
            </button>
            {onToggleMute && (
              <button
                type="button"
                role="menuitem"
                className="row-overflow-item !min-h-[42px] !text-sm !px-3 border border-[var(--border)]"
                onClick={() => {
                  onToggleMute(contest);
                  setOpen(false);
                }}
              >
                {isMuted ? (
                  <Volume2 size={15} aria-hidden="true" />
                ) : (
                  <VolumeX size={15} aria-hidden="true" />
                )}
                <span>{isMuted ? "Unmute contest" : "Mute contest"}</span>
              </button>
            )}
          </div>
        </div>
      </PortalModalSheet>
    </div>
  );
}

// ─── Desktop timetable row ─────────────────────────────────────────────────────
export function TimetableRow({
  contest,
  tz,
  notifScheduled,
  onScheduleNotif,
  isFavorite = false,
  onToggleFavorite,
  isMuted = false,
  onToggleMute,
  highlightedContestId,
  onHoverContest,
  onContestMode,
}: ContestCardProps) {
  const nowMs = useNow();
  const effectiveNow = nowMs ?? contest.startMs - 1;
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);

  const section = categorizeContest(contest, tz, effectiveNow);
  const soon = nowMs !== null && isStartingSoon(contest, effectiveNow);
  const isLive = nowMs !== null && effectiveNow >= startMs && effectiveNow < endMs;
  const isEstimated = contest.confidence === "estimated";
  const isHighlighted = highlightedContestId === contest.id;
  const slug = contestToSlug(contest);

  const isLongRunning = section === "long-running";
  const stateClass =
    isLongRunning
      ? ""
      : isLive
        ? "state-live"
        : soon
          ? "state-soon"
          : "";

  return (
    <div
      className={`contest-row ${stateClass} ${isHighlighted ? "is-ribbon-linked" : ""} ${isMuted ? "is-muted" : ""
        }`}
      data-contest-id={contest.id}
      role="row"
      onMouseEnter={() => onHoverContest?.(contest.id)}
      onMouseLeave={() => onHoverContest?.(null)}
    >
      {/* Name + platform + stretched Link to /contests/[slug] */}
      <div className="row-name px-0 py-1" role="cell">
        <PlatformLogo platform={contest.platform} size={28} />
        <ViewTransition name={`contest-${slug}`} share="morph" default="none">
          <div className="min-w-0">
            <span className="row-platform inline-flex items-center gap-1.5 flex-wrap" style={{ marginBottom: 2 }}>
              <span>{contest.platform}</span>
              {isEstimated && <span className="badge-estimated">EST.</span>}
              {isLongRunning && <span className="badge-long-running">Long-running</span>}
            </span>
            <Link
              href={`/contests/${slug}`}
              transitionTypes={["nav-forward"]}
              className="row-contest-name contest-row-link"
              title={contest.name}
            >
              {contest.name}
            </Link>
          </div>
        </ViewTransition>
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
            <CountdownDisplay
              targetMs={endMs}
              className="text-[var(--live-text)] text-sm"
              urgent={false}
            />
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

      {/* Favorite + 3 actions (Focus, Remind, Open) + "..." overflow menu, raised above stretched link */}
      <div className="row-actions contest-row-actions" role="cell">
        {onToggleFavorite && (
          <button
            type="button"
            className="btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(contest);
            }}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite ? `Remove ${contest.name} from favorites` : `Favorite ${contest.name}`
            }
            title={isFavorite ? "Favorited" : "Add to favorites"}
            style={
              isFavorite
                ? { color: "var(--brand-amber)", borderColor: "var(--border-amber)" }
                : undefined
            }
          >
            <Star size={13} fill={isFavorite ? "currentColor" : "none"} />
          </button>
        )}

        <button
          type="button"
          className="btn-icon"
          onClick={(e) => {
            e.stopPropagation();
            onContestMode(contest);
          }}
          aria-label={`Focus mode for ${contest.name}`}
          title="Focus mode"
        >
          <Maximize2 size={13} />
        </button>

        <ReminderControl
          contest={contest}
          isScheduled={notifScheduled.has(contest.id)}
          onScheduleNotif={onScheduleNotif}
          variant="icon"
        />

        {contest.url ? (
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="btn-icon"
            aria-label={`Open ${contest.name} on ${contest.platform}`}
            title={`Open on ${contest.platform}`}
          >
            <ExternalLink size={13} />
          </a>
        ) : (
          <span
            className="btn-icon opacity-45 cursor-not-allowed"
            aria-label={`Link unavailable for ${contest.name}`}
            title="Link unavailable"
          >
            <ExternalLink size={13} />
          </span>
        )}

        <RowOverflowMenu
          contest={contest}
          isMuted={isMuted}
          onToggleMute={onToggleMute}
        />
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
  isFavorite = false,
  onToggleFavorite,
  isMuted = false,
  onToggleMute,
  highlightedContestId,
  onHoverContest,
  onContestMode,
}: ContestCardProps) {
  const nowMs = useNow();
  const effectiveNow = nowMs ?? contest.startMs - 1;
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);

  const section = categorizeContest(contest, tz, effectiveNow);
  const soon = nowMs !== null && isStartingSoon(contest, effectiveNow);
  const isLive = nowMs !== null && effectiveNow >= startMs && effectiveNow < endMs;
  const isEstimated = contest.confidence === "estimated";
  const isHighlighted = highlightedContestId === contest.id;
  const slug = contestToSlug(contest);

  const isLongRunning = section === "long-running";
  const stateClass =
    isLongRunning
      ? ""
      : isLive
        ? "state-live"
        : soon
          ? "state-soon"
          : "";

  return (
    <div
      className={`contest-card-mobile ${stateClass} ${isHighlighted ? "is-ribbon-linked" : ""} ${isMuted ? "is-muted" : ""
        }`}
      data-contest-id={contest.id}
      onMouseEnter={() => onHoverContest?.(contest.id)}
      onMouseLeave={() => onHoverContest?.(null)}
    >
      {/* Header row */}
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <PlatformLogo platform={contest.platform} size={28} />
        <span className="row-platform">{contest.platform}</span>
        {isEstimated && <span className="badge-estimated">EST.</span>}
        {isLongRunning && <span className="badge-long-running">Long-running</span>}
        {isLive && !isLongRunning && (
          <span className="flex items-center gap-1.5 ml-auto">
            <span className="live-dot" aria-hidden="true" />
            <span className="text-[var(--live-text)] text-xs font-mono font-semibold">
              LIVE
            </span>
          </span>
        )}
        {soon && !isLive && !isLongRunning && (
          <span className="ml-auto text-[var(--text-amber)] text-[11px] font-mono font-semibold">
            SOON
          </span>
        )}
      </div>

      {/* Stretched link to /contests/[slug] */}
      <Link
        href={`/contests/${slug}`}
        transitionTypes={["nav-forward"]}
        className="contest-row-link block text-sm font-semibold text-[var(--text-primary)] mb-2 leading-snug font-heading line-clamp-2"
        title={contest.name}
        style={{ fontFamily: "var(--font-heading)" }}
      >
        {contest.name}
      </Link>

      {/* Time + countdown row */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <span className="block text-[10px] text-[var(--text-muted)] font-mono mb-0.5">
            {formatDateOnly(startMs, tz)}
          </span>
          <span className="text-xs font-mono text-[var(--text-secondary)] whitespace-nowrap">
            {formatTimeOnly(startMs, tz)}
          </span>
        </div>
        <div className="text-right flex-shrink-0">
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

      {/* 3 clean actions + "..." overflow raised above stretched link */}
      <div className="contest-row-actions flex items-center gap-2 flex-wrap">
        <button
          type="button"
          className="btn-primary text-xs px-3 py-1.5"
          style={{ minHeight: 32 }}
          onClick={(e) => {
            e.stopPropagation();
            onContestMode(contest);
          }}
          aria-label={`Focus mode for ${contest.name}`}
        >
          <Maximize2 size={12} />
          Focus
        </button>

        {onToggleFavorite && (
          <button
            type="button"
            className="btn-icon touch-target"
            style={{
              minHeight: 32,
              minWidth: 32,
              ...(isFavorite
                ? { color: "var(--brand-amber)", borderColor: "var(--border-amber)" }
                : {}),
            }}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(contest);
            }}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite ? `Remove ${contest.name} from favorites` : `Favorite ${contest.name}`
            }
          >
            <Star size={12} fill={isFavorite ? "currentColor" : "none"} />
          </button>
        )}

        <ReminderControl
          contest={contest}
          isScheduled={notifScheduled.has(contest.id)}
          onScheduleNotif={onScheduleNotif}
          variant="icon"
        />

        {contest.url ? (
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="btn-icon touch-target"
            style={{ minHeight: 32, minWidth: 32 }}
            aria-label={`Open ${contest.name} on ${contest.platform}`}
            title={`Open on ${contest.platform}`}
          >
            <ExternalLink size={12} />
          </a>
        ) : (
          <span
            className="btn-icon touch-target opacity-45 cursor-not-allowed"
            style={{ minHeight: 32, minWidth: 32 }}
            aria-label={`Link unavailable for ${contest.name}`}
            title="Link unavailable"
          >
            <ExternalLink size={12} />
          </span>
        )}

        <RowOverflowMenu
          contest={contest}
          isMuted={isMuted}
          onToggleMute={onToggleMute}
        />
      </div>
    </div>
  );
}
