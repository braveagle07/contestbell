"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { m, useMotionValue, useSpring, useReducedMotion } from "motion/react";
import { BRAND_LOGOS } from "@/lib/platforms";
import { SPRINGS } from "@/lib/motion";

interface BrandLogoProps {
  variant?: "header" | "footer";
  /** Incrementing counter triggers one physical bell strike + concentric sound waves */
  strikeSeq?: number;
}

/**
 * Signature 3: Bell Physics
 * Header variant renders the exact ContestBell SVG geometry cleanly inline so
 * the bell pivots from (80, 13) as a damped spring pendulum driven gently by
 * pointer/scroll velocity, and executes one deliberate strike + radiating brace
 * sound waves on contest start or reminder trigger (no continuous loops).
 * Footer variant preserves the static crisp <img> mark.
 */
export default function BrandLogo({ variant = "header", strikeSeq = 0 }: BrandLogoProps) {
  const height = variant === "header" ? 38 : 28;
  // ViewBox is 140x96 -> exact proportional width
  const width = Math.round((height * 140) / 96);
  const fontSize = variant === "header" ? "1.1875rem" : "1.125rem";

  const reducedMotion = useReducedMotion();
  const rawAngle = useMotionValue(0);
  const pendulumAngle = useSpring(rawAngle, SPRINGS.soft);
  const decayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isStriking, setIsStriking] = useState(false);

  // Subtle pointer & scroll velocity coupling for header pendulum
  useEffect(() => {
    if (variant !== "header" || reducedMotion) return;

    let lastX = 0;
    let lastScrollY = window.scrollY;
    let lastTime = performance.now();
    let initializedPointer = false;

    const nudge = (deg: number) => {
      if (document.visibilityState !== "visible") return;
      const clamped = Math.max(-7, Math.min(7, deg));
      rawAngle.set(clamped);
      if (decayTimerRef.current) clearTimeout(decayTimerRef.current);
      decayTimerRef.current = setTimeout(() => {
        rawAngle.set(0);
      }, 90);
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (!initializedPointer) {
        initializedPointer = true;
        lastX = e.clientX;
        lastTime = now;
        return;
      }
      const dt = Math.max(16, now - lastTime);
      const vx = (e.clientX - lastX) / dt; // px per ms
      lastX = e.clientX;
      lastTime = now;
      if (Math.abs(vx) > 0.15) {
        nudge(-vx * 3.5);
      }
    };

    const onScroll = () => {
      const sy = window.scrollY;
      const dy = sy - lastScrollY;
      lastScrollY = sy;
      if (Math.abs(dy) > 2) {
        nudge(dy * 0.14);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      if (decayTimerRef.current) clearTimeout(decayTimerRef.current);
    };
  }, [variant, reducedMotion, rawAngle]);

  // Trigger one physical strike + radiating sound arcs when strikeSeq increments
  useEffect(() => {
    if (variant !== "header" || strikeSeq <= 0 || reducedMotion) return;

    const onTimer = setTimeout(() => setIsStriking(true), 0);
    const offTimer = setTimeout(() => setIsStriking(false), 950);
    return () => {
      clearTimeout(onTimer);
      clearTimeout(offTimer);
    };
  }, [variant, strikeSeq, reducedMotion]);

  return (
    <span
      className="inline-flex items-center gap-2.5 select-none"
      style={{ opacity: variant === "footer" ? 0.9 : 1 }}
    >
      {variant === "header" ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="4 6 152 96"
          width={width}
          height={height}
          role="img"
          aria-label="ContestBell"
          className={`bell-physics-mark flex-shrink-0 ${isStriking ? "is-striking" : ""}`}
          data-bell-striking={isStriking ? "true" : "false"}
          style={{ width, height, overflow: "visible" }}
        >
          {/* Acoustic curly braces */}
          <path
            d="M30 36 C22 36 22 40 22 46 V54 C22 58 18 60 14 60 C18 60 22 62 22 66 V74 C22 80 22 84 30 84"
            fill="none"
            stroke="var(--bell-brace)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M130 36 C138 36 138 40 138 46 V54 C138 58 142 60 146 60 C142 60 138 62 138 66 V74 C138 80 138 84 130 84"
            fill="none"
            stroke="var(--bell-brace)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Concentric strike sound-wave arcs radiating from braces (one-shot on strike) */}
          {isStriking && !reducedMotion && (
            <g aria-hidden="true" key={`strike-${strikeSeq}`}>
              <m.path
                d="M16 42 C10 50 10 70 16 78"
                fill="none"
                stroke="var(--bell-amber)"
                strokeWidth="3.5"
                strokeLinecap="round"
                initial={{ opacity: 0.85, x: 0, scale: 0.94 }}
                animate={{ opacity: 0, x: -9, scale: 1.08 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                style={{ originX: "16px", originY: "60px" }}
              />
              <m.path
                d="M12 34 C4 46 4 74 12 86"
                fill="none"
                stroke="var(--bell-amber)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ opacity: 0.7, x: 0, scale: 0.94 }}
                animate={{ opacity: 0, x: -16, scale: 1.14 }}
                transition={{ duration: 0.85, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                style={{ originX: "12px", originY: "60px" }}
              />
              <m.path
                d="M144 42 C150 50 150 70 144 78"
                fill="none"
                stroke="var(--bell-amber)"
                strokeWidth="3.5"
                strokeLinecap="round"
                initial={{ opacity: 0.85, x: 0, scale: 0.94 }}
                animate={{ opacity: 0, x: 9, scale: 1.08 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                style={{ originX: "144px", originY: "60px" }}
              />
              <m.path
                d="M148 34 C156 46 156 74 148 86"
                fill="none"
                stroke="var(--bell-amber)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ opacity: 0.7, x: 0, scale: 0.94 }}
                animate={{ opacity: 0, x: 16, scale: 1.14 }}
                transition={{ duration: 0.85, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                style={{ originX: "148px", originY: "60px" }}
              />
            </g>
          )}

          {/* Bell pendulum rotating around top pin (80, 13) */}
          <m.g
            style={{
              originX: "80px",
              originY: "13px",
              rotate: reducedMotion ? 0 : pendulumAngle,
            }}
            animate={
              isStriking && !reducedMotion
                ? { rotate: [0, 15, -12, 7, -3, 0] }
                : undefined
            }
            transition={
              isStriking && !reducedMotion
                ? { duration: 0.85, ease: [0.16, 1, 0.3, 1] }
                : SPRINGS.soft
            }
          >
            <circle cx="80" cy="13" r="4" fill="var(--bell-amber)" />
            <path
              d="M80 18 C61 18 50 32 50 50 V68 L42 80 H118 L110 68 V50 C110 32 99 18 80 18 Z"
              fill="var(--bell-amber)"
            />
            <circle cx="80" cy="92" r="7" fill="var(--bell-amber)" />
          </m.g>
        </svg>
      ) : (
        <>
          <Image
            src={BRAND_LOGOS.markDark}
            alt=""
            width={width}
            height={height}
            unoptimized
            className="brand-mark-dark flex-shrink-0"
            style={{ width, height }}
          />
          <Image
            src={BRAND_LOGOS.markLight}
            alt=""
            width={width}
            height={height}
            unoptimized
            className="brand-mark-light flex-shrink-0"
            style={{ width, height }}
          />
        </>
      )}

      <span
        style={{
          fontFamily: "var(--font-heading)",
          fontWeight: 700,
          fontSize,
          letterSpacing: "-0.025em",
          lineHeight: 1,
          whiteSpace: "nowrap",
        }}
      >
        <span style={{ color: "var(--text-primary)" }}>Contest</span>
        <span style={{ color: "var(--brand-amber)" }}>Bell</span>
      </span>
    </span>
  );
}
