"use client";

import { useEffect, useState } from "react";

interface LivingFieldProps {
  /** Normalized atmospheric urgency 0..1 computed from time to nearest contest */
  tension: number;
}

/**
 * Signature 2: Living Field
 * Ambient background layer driven by a single CSS variable `--tension` (0..1).
 * - Far away (<0.25): virtually static
 * - Within 1h (0.25..0.7): slow pulse rings emanating behind the hero area
 * - Within 10m (0.7..0.99): tighter ring cadence
 * - Live (1.0): steady amber glow
 * Pauses automatically when the tab is hidden and falls back to static rendering
 * under `prefers-reduced-motion` or degraded frame times.
 */
export default function LivingField({ tension }: LivingFieldProps) {
  const [paused, setPaused] = useState(false);
  const [degraded, setDegraded] = useState(false);

  // Sync single --tension variable to root so hero/timeline/rings read the same signal
  useEffect(() => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(tension) ? tension : 0));
    document.documentElement.style.setProperty("--tension", clamped.toFixed(3));
    return () => {
      document.documentElement.style.removeProperty("--tension");
    };
  }, [tension]);

  // Pause ambient animations when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      setPaused(document.visibilityState !== "visible");
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Lightweight adaptive performance guard: sample short window during active pulse
  useEffect(() => {
    if (paused || degraded || tension < 0.25 || tension >= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    let last = performance.now();
    let slowFrames = 0;
    let samples = 0;

    const sampleFrame = (now: number) => {
      const dt = now - last;
      last = now;
      samples += 1;
      if (dt > 34) slowFrames += 1;
      if (slowFrames >= 6) {
        setDegraded(true);
        return;
      }
      if (samples < 24) {
        rafId = requestAnimationFrame(sampleFrame);
      }
    };

    rafId = requestAnimationFrame(sampleFrame);
    return () => cancelAnimationFrame(rafId);
  }, [tension, paused, degraded]);

  const isLive = tension >= 0.995;
  const showRings = !paused && !degraded && tension >= 0.25 && !isLive;

  // Map tension [0.25..0.99] -> ring cadence [7.5s .. 2.6s]
  const cadenceSec = Math.max(2.6, 7.5 - ((tension - 0.25) / 0.75) * 4.9).toFixed(2);

  return (
    <div
      className="living-field"
      data-field-mode={degraded ? "static" : isLive ? "live" : showRings ? "pulse" : "idle"}
      aria-hidden="true"
      style={
        {
          "--tension": Math.max(0, Math.min(1, tension)).toFixed(3),
          "--field-cadence": `${cadenceSec}s`,
        } as React.CSSProperties
      }
    >
      <div className="living-field-glow" />
      {showRings && (
        <div className="living-field-rings">
          <span className="living-ring living-ring-1" />
          <span className="living-ring living-ring-2" />
        </div>
      )}
    </div>
  );
}
