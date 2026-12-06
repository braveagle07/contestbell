"use client";

import { computeCountdown } from "@/lib/utils";
import { useNow } from "@/lib/now";

interface CountdownDisplayProps {
  targetMs: number;
  className?: string;
  urgent?: boolean;
}

const SEPARATOR_CHARS = new Set([":", "d", "h", "m", "s", " "]);

export default function CountdownDisplay({
  targetMs,
  className = "",
  urgent,
}: CountdownDisplayProps) {
  const nowMs = useNow();

  // Placeholder on server and initial hydration to avoid hydration mismatches
  if (nowMs === null) {
    return (
      <span
        role="timer"
        className={`inline-flex items-baseline font-mono tabular-nums text-[var(--text-muted)] ${className}`}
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
        className={`inline-flex items-baseline font-mono tabular-nums text-[var(--live-text)] font-semibold ${className}`}
        aria-label="Live"
      >
        Live
      </span>
    );
  }

  const isUrgent = urgent ?? cd.isUrgent;
  const chars = cd.text.split("");

  return (
    <span
      role="timer"
      className={`inline-flex items-baseline font-mono tabular-nums ${
        isUrgent ? "text-[var(--text-amber)]" : "text-[var(--text-secondary)]"
      } ${className}`}
      aria-label={`Countdown: ${cd.text}`}
    >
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
