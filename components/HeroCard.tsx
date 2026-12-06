"use client";

import { ViewTransition } from "react";
import Link from "next/link";
import { Contest } from "@/app/types";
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
import { ArrowUpRight, CalendarPlus, Download, ExternalLink, Maximize2 } from "lucide-react";

interface HeroCardProps {
  contest: Contest;
  reason?: string | null;
  tz: string;
  onContestMode: (c: Contest) => void;
}

export default function HeroCard({ contest, reason, tz, onContestMode }: HeroCardProps) {
  const nowMs = useNow();
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);
  const isLive = nowMs !== null && nowMs >= startMs && nowMs < endMs;
  const isEstimated = contest.confidence === "estimated";
  const slug = contestToSlug(contest);

  return (
    <section
      className="hero-card reveal-mask"
      aria-label={`Featured contest: ${contest.name}`}
    >
      <div style={{ position: "relative" }}>
        {/* Amber accent mark */}
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 56,
            height: 56,
            borderRadius: "0 10px 0 56px",
            background: "var(--amber-glow)",
            border: "1px solid var(--border-amber)",
          }}
          aria-hidden="true"
        />

        {/* Row 1: platform + label */}
        <div className="flex items-center gap-2.5 mb-4">
          <PlatformLogo platform={contest.platform} size={36} />
          <span
            className="text-xs font-semibold uppercase tracking-widest"
            style={{
              color: "var(--text-muted)",
              fontFamily: "var(--font-heading)",
              letterSpacing: "0.12em",
            }}
          >
            {contest.platform}
          </span>
          {isEstimated && <span className="badge-estimated">EST.</span>}
          <span
            className="ml-auto text-xs font-mono px-2 py-0.5 rounded"
            style={{
              fontFamily: "var(--font-mono)",
              color: "var(--text-muted)",
              background: "var(--bg-overlay)",
              border: "1px solid var(--border)",
            }}
          >
            {reason ?? "NEXT UP"}
          </span>
        </div>

        {/* Contest name — links to /contests/[slug] with ViewTransition */}
        <h2
          className="font-heading mb-5 leading-tight"
          style={{
            fontFamily: "var(--font-heading)",
            fontSize: "clamp(1.1rem, 3vw, 1.6rem)",
            fontWeight: 700,
            color: "var(--text-primary)",
            maxWidth: "82%",
          }}
        >
          <ViewTransition name={`hero-title-${slug}`} share="morph" default="none">
            <Link
              href={`/contests/${slug}`}
              transitionTypes={["nav-forward"]}
              className="hero-title-link inline-flex items-baseline gap-1.5 hover:text-[var(--text-amber)] transition-colors"
            >
              <span>{contest.name}</span>
              <ArrowUpRight
                size={16}
                aria-hidden="true"
                className="inline-block opacity-60 flex-shrink-0"
              />
            </Link>
          </ViewTransition>
        </h2>
      </div>

      {/* Countdown — big, tabular + seconds ring */}
      <div className="mb-5">
        <span
          className="block text-[10px] font-mono uppercase tracking-widest mb-1.5"
          style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          {isLive ? "ends in" : "starts in"}
        </span>
        <CountdownDisplay
          targetMs={isLive ? endMs : startMs}
          className="text-2xl font-semibold"
          urgent={isLive ? false : undefined}
          showRing
        />
      </div>

      {/* Meta row */}
      <div
        className="flex flex-wrap gap-x-6 gap-y-1 mb-6 font-mono text-sm"
        style={{ fontFamily: "var(--font-mono)" }}
      >
        <span style={{ color: "var(--text-secondary)" }}>{formatDisplayTime(startMs, tz)}</span>
        <span style={{ color: "var(--text-muted)" }}>
          Duration:{" "}
          <span style={{ color: "var(--text-secondary)" }}>
            {formatDuration(contest.durationSec)}
          </span>
        </span>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-3 items-center">
        <button
          className="btn-primary"
          onClick={() => onContestMode(contest)}
          aria-label={`Focus Mode — ${contest.name}`}
        >
          <Maximize2 size={13} aria-hidden="true" />
          Focus Mode
        </button>
        <a
          href={contest.url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-ghost"
          aria-label={`Open Contest — ${contest.name} on ${contest.platform}`}
          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <ExternalLink size={13} aria-hidden="true" />
          Open Contest
        </a>
        <button
          className="btn-ghost"
          onClick={() => window.open(googleCalendarUrl(contest), "_blank", "noopener")}
          aria-label="Add to Google Calendar"
        >
          <CalendarPlus size={13} aria-hidden="true" />
          Calendar
        </button>
        <button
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
