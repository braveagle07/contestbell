"use client";

import { useState, useEffect, useRef } from "react";
import { computeCountdown } from "@/lib/utils";
import { useNow } from "@/lib/now";

interface FlipDigitProps {
  value: string;
}

function FlipDigit({ value }: FlipDigitProps) {
  const [current, setCurrent] = useState(value);
  const [flipping, setFlipping] = useState(false);
  const prevRef = useRef(value);

  useEffect(() => {
    if (value !== prevRef.current) {
      const startTimer = setTimeout(() => setFlipping(true), 0);
      const endTimer = setTimeout(() => {
        setCurrent(value);
        setFlipping(false);
        prevRef.current = value;
      }, 120);
      return () => {
        clearTimeout(startTimer);
        clearTimeout(endTimer);
      };
    }
  }, [value]);

  return (
    <span className="digit-wrap" aria-hidden="true">
      <span className={`digit-inner ${flipping ? "flip-in" : ""}`}>
        {current}
      </span>
    </span>
  );
}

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
        className={`font-mono tabular-nums text-[var(--text-muted)] ${className}`}
        aria-label="Countdown loading"
      >
        --:--
      </span>
    );
  }

  const cd = computeCountdown(targetMs, nowMs);

  if (cd.isOver) {
    return (
      <span
        className={`font-mono tabular-nums text-[var(--live-text)] font-semibold ${className}`}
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
      className={`font-mono tabular-nums ${
        isUrgent ? "text-[var(--text-amber)]" : "text-[var(--text-secondary)]"
      } ${className}`}
      aria-label={`Countdown: ${cd.text}`}
    >
      {chars.map((ch, i) =>
        SEPARATOR_CHARS.has(ch) ? (
          <span key={i} className="text-[var(--text-muted)] mx-px">
            {ch}
          </span>
        ) : (
          <FlipDigit key={`${i}-${ch}`} value={ch} />
        )
      )}
    </span>
  );
}
