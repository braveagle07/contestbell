"use client";

import { computeCountdown } from "@/lib/utils";
import { useNow } from "@/lib/now";

interface CountdownDisplayProps {
  targetMs: number;
  className?: string;
  urgent?: boolean;
  /** Render thin seconds progress ring alongside tabular countdown */
  showRing?: boolean;
  ringSize?: number;
}

const SEPARATOR_CHARS = new Set([":", "d", "h", "m", "s", " "]);

export default function CountdownDisplay({
  targetMs,
  className = "",
  urgent,
  showRing = false,
  ringSize = 18,
}: CountdownDisplayProps) {
  const nowMs = useNow();

  // Placeholder on server and initial hydration to avoid hydration mismatches
  if (nowMs === null) {
    return (
      <span
        role="timer"
        className={`inline-flex items-center gap-2 font-mono tabular-nums text-[var(--text-muted)] ${className}`}
        aria-label="Countdown loading"
      >
        <span>--:--</span>
      </span>
    );
  }

  const cd = computeCountdown(targetMs, nowMs);

  if (cd.isOver) {
    return (
      <span
        role="timer"
        className={`inline-flex items-center gap-2 font-mono tabular-nums text-[var(--live-text)] font-semibold ${className}`}
        aria-label="Live"
      >
        Live
      </span>
    );
  }

  const isUrgent = urgent ?? cd.isUrgent;
  const chars = cd.text.split("");
  const showSecRing = showRing && targetMs - nowMs <= 48 * 3600 * 1000;

  // Thin progress ring geometry
  const radius = (ringSize - 3) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, cd.secs / 60));
  const dashOffset = circumference * (1 - progress);

  return (
    <span
      role="timer"
      className={`inline-flex items-center gap-2 font-mono tabular-nums ${
        isUrgent ? "text-[var(--text-amber)]" : "text-[var(--text-secondary)]"
      } ${className}`}
      aria-label={`Countdown: ${cd.text}`}
    >
      {showSecRing && (
        <svg
          width={ringSize}
          height={ringSize}
          viewBox={`0 0 ${ringSize} ${ringSize}`}
          className="countdown-ring flex-shrink-0"
          aria-hidden="true"
          style={{ transform: "rotate(-90deg)" }}
        >
          <circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={radius}
            fill="none"
            stroke="var(--border-hover)"
            strokeWidth={1.75}
          />
          <circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={radius}
            fill="none"
            stroke={isUrgent ? "var(--amber)" : "var(--text-secondary)"}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="countdown-ring-arc"
          />
        </svg>
      )}
      <span className="inline-flex items-baseline tabular-nums" aria-hidden="true">
        {chars.map((ch, i) =>
          SEPARATOR_CHARS.has(ch) ? (
            <span key={`sep-${i}`} className="text-[var(--text-muted)] mx-px">
              {ch}
            </span>
          ) : (
            <span key={`${i}-${ch}`} className="cd-digit-tick">
              {ch}
            </span>
          )
        )}
      </span>
    </span>
  );
}
