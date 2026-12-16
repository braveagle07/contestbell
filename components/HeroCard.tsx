"use client";

import { ViewTransition } from "react";
import Link from "next/link";
import { Contest } from "@/app/types";
import type { ReminderLeadOffset } from "@/lib/prefs";
import {
  formatDisplayTime,
  formatDuration,
  googleCalendarUrl,
  downloadICS,
} from "@/lib/utils";
import { contestToSlug } from "@/lib/contest-slug";
import { useNow } from "@/lib/now";
import PlatformLogo from "./PlatformLogo";
import CountdownDisplay from "./CountdownDisplay";
import ReminderControl from "./ReminderControl";
import { ArrowUpRight, CalendarPlus, Download, ExternalLink, Maximize2 } from "lucide-react";

interface HeroCardProps {
  contest: Contest;
  reason?: string | null;
  tz: string;
  notifScheduled?: Set<string>;
  onScheduleNotif?: (c: Contest) => void;
  activeOffsets?: ReminderLeadOffset[];
  onToggleOffset?: (c: Contest, offset: ReminderLeadOffset) => void;
  onContestMode: (c: Contest) => void;
}

function extractDivisionTag(contest: Contest): string {
  const divMatch = contest.name.match(/\bDiv\.?\s*[1-4](?:\s*[+]\s*[1-4])?/i);
  if (divMatch) return `${divMatch[0]} · ${contest.kind}`;
  return contest.kind;
}

export default function HeroCard({
  contest,
  reason,
  tz,
  notifScheduled,
  onScheduleNotif,
  activeOffsets,
  onToggleOffset,
  onContestMode,
}: HeroCardProps) {
  const nowMs = useNow();
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);
  const isLive = nowMs !== null && nowMs >= startMs && nowMs < endMs;
  const isEstimated = contest.confidence === "estimated";
  const slug = contestToSlug(contest);
  const hasUrl = Boolean(contest.url);

  return (
    <section
      className="hero-card reveal-mask h-full flex flex-col justify-between"
      aria-label={`Featured contest: ${contest.name}`}
    >
      {/* Row 1: platform + classification + priority reason */}
      <div className="flex items-center gap-2.5 flex-wrap mb-4">
        <PlatformLogo platform={contest.platform} size={36} />
        <span
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: "var(--text-muted)",
            fontFamily: "var(--font-heading)",
            letterSpacing: "0.1em",
          }}
        >
          {contest.platform}
        </span>
        <span
          className="text-[11px] font-mono uppercase px-2 py-0.5 rounded"
          style={{
            color: "var(--text-secondary)",
            background: "var(--bg-overlay)",
            border: "1px solid var(--border)",
          }}
        >
          {extractDivisionTag(contest)}
        </span>
        {isEstimated && <span className="badge-estimated">EST.</span>}
        <span
          className="ml-auto text-xs font-mono px-2.5 py-0.5 rounded"
          style={{
            fontFamily: "var(--font-mono)",
            color: isLive ? "var(--live-text)" : "var(--text-amber)",
            background: isLive ? "var(--live-bg)" : "var(--amber-glow)",
            border: `1px solid ${isLive ? "var(--live-border)" : "var(--border-amber)"}`,
          }}
        >
          {reason ?? "NEXT UP"}
        </span>
      </div>

      {/* Main grid: title/meta + clean tabular countdown */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 mb-5">
        <div className="min-w-0 flex-1">
          <h2
            className="font-heading leading-tight mb-2"
            style={{
              fontFamily: "var(--font-heading)",
              fontSize: "clamp(1.15rem, 2.8vw, 1.55rem)",
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            <ViewTransition name={`hero-title-${slug}`} share="morph" default="none">
              <Link
                href={`/contests/${slug}`}
                transitionTypes={["nav-forward"]}
                className="hero-title-link inline-flex items-baseline gap-1.5 max-w-full break-words hover:text-[var(--accent-primary)] transition-colors"
              >
                <span>{contest.name}</span>
                <ArrowUpRight
                  size={15}
                  aria-hidden="true"
                  className="inline-block opacity-60 flex-shrink-0"
                />
              </Link>
            </ViewTransition>
          </h2>

          <div
            className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs sm:text-sm"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <span style={{ color: "var(--text-secondary)" }}>
              {formatDisplayTime(startMs, tz)}
            </span>
            <span style={{ color: "var(--text-muted)" }}>
              Duration:{" "}
              <span style={{ color: "var(--text-secondary)" }}>
                {formatDuration(contest.durationSec)}
              </span>
            </span>
          </div>
        </div>

        {/* Clean tabular countdown — no circular ring */}
        <div
          className="px-4 py-3 rounded-md flex-shrink-0"
          style={{
            background: "var(--bg-overlay)",
            border: "1px solid var(--border)",
          }}
        >
          <span
            className="block text-[10px] font-mono uppercase tracking-widest mb-1"
            style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
          >
            {isLive ? "ends in" : "starts in"}
          </span>
          <CountdownDisplay
            targetMs={isLive ? endMs : startMs}
            className="text-2xl font-semibold"
            urgent={isLive ? false : undefined}
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-2.5 items-center">
        <button
          type="button"
          className="btn-primary"
          onClick={() => onContestMode(contest)}
          aria-label={`Start Focus Mode — ${contest.name}`}
        >
          <Maximize2 size={13} aria-hidden="true" />
          Start Focus Mode
        </button>

        {hasUrl ? (
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost"
            aria-label={`Open Contest — ${contest.name} on ${contest.platform}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <ExternalLink size={13} aria-hidden="true" />
            Open contest
          </a>
        ) : (
          <span
            className="btn-ghost opacity-60 cursor-not-allowed"
            aria-label={`Link unavailable for ${contest.name}`}
          >
            Link unavailable
          </span>
        )}

        {onScheduleNotif && (
          <ReminderControl
            contest={contest}
            isScheduled={Boolean(notifScheduled?.has(contest.id))}
            onScheduleNotif={onScheduleNotif}
            activeOffsets={activeOffsets}
            onToggleOffset={onToggleOffset}
            variant="button"
          />
        )}

        <button
          type="button"
          className="btn-ghost"
          onClick={() => window.open(googleCalendarUrl(contest), "_blank", "noopener")}
          aria-label="Add to Google Calendar"
        >
          <CalendarPlus size={13} aria-hidden="true" />
          Calendar
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => downloadICS(contest)}
          aria-label="Download .ics with alarms"
        >
          <Download size={13} aria-hidden="true" />
          .ics
        </button>
      </div>
    </section>
  );
}
