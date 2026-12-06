"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Contest } from "@/app/types";
import { computeCountdown } from "@/lib/utils";
import { useNow } from "@/lib/now";
import PlatformLogo from "./PlatformLogo";
import { X, ExternalLink, Timer } from "lucide-react";

interface ContestModeProps {
  contest: Contest;
  onClose: () => void;
}

export default function ContestMode({ contest, onClose }: ContestModeProps) {
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);
  const nowMs = useNow();
  const [openedAtMs] = useState<number>(() => Date.now());
  const [popupBlocked, setPopupBlocked] = useState(false);
  const hasAutoOpened = useRef(false);

  const effectiveNow = nowMs ?? startMs - 1;
  const isLive = effectiveNow >= startMs && effectiveNow < endMs;
  const targetMs = isLive ? endMs : startMs;
  const cd = computeCountdown(targetMs, effectiveNow);
  const focusTime = nowMs !== null ? Math.max(0, Math.floor((nowMs - openedAtMs) / 1000)) : 0;

  // Auto-open contest when timer hits 0
  useEffect(() => {
    if (nowMs === null) return;
    if (!hasAutoOpened.current && nowMs >= startMs && nowMs < startMs + 5000) {
      hasAutoOpened.current = true;
      const win = window.open(contest.url, "_blank", "noopener,noreferrer");
      if (!win) {
        const t = setTimeout(() => setPopupBlocked(true), 0);
        return () => clearTimeout(t);
      }
    }
  }, [nowMs, startMs, contest.url]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const formatFocus = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const handleOpen = useCallback(() => {
    const win = window.open(contest.url, "_blank", "noopener,noreferrer");
    if (!win) setPopupBlocked(true);
    else setPopupBlocked(false);
  }, [contest.url]);

  const renderDigit = (val: string) => (
    <span
      key={val}
      style={{
        display: "inline-block",
        fontFamily: "var(--font-mono)",
        fontSize: "clamp(3rem, 10vw, 7rem)",
        fontWeight: 700,
        color: cd.isUrgent || isLive ? "var(--amber)" : "var(--text-primary)",
        letterSpacing: "-0.04em",
        lineHeight: 1,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {val}
    </span>
  );

  const timeStr =
    nowMs === null
      ? "--:--:--"
      : cd.isOver
      ? "Live"
      : cd.text;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Contest mode: ${contest.name}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 500,
        background: "rgba(10,12,18,0.97)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backdropFilter: "blur(20px)",
        padding: "2rem",
      }}
    >
      {/* Close */}
      <button
        onClick={onClose}
        aria-label="Exit contest mode"
        style={{
          position: "absolute",
          top: 20,
          right: 20,
          background: "transparent",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-sm)",
          color: "var(--text-secondary)",
          cursor: "pointer",
          padding: "8px",
          display: "flex",
          alignItems: "center",
        }}
      >
        <X size={18} />
      </button>

      {/* Focus timer */}
      <div
        style={{
          position: "absolute",
          top: 24,
          left: 24,
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontFamily: "var(--font-mono)",
          fontSize: "0.75rem",
          color: "var(--text-muted)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <Timer size={12} />
        Focus: {formatFocus(focusTime)}
      </div>

      {/* Platform */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <PlatformLogo platform={contest.platform} size={32} />
        <span
          style={{
            fontFamily: "var(--font-heading)",
            fontSize: "0.875rem",
            fontWeight: 600,
            color: "var(--text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.12em",
          }}
        >
          {contest.platform}
        </span>
      </div>

      {/* Contest name */}
      <h1
        style={{
          fontFamily: "var(--font-heading)",
          fontSize: "clamp(1.1rem, 3vw, 1.75rem)",
          fontWeight: 700,
          color: "var(--text-primary)",
          textAlign: "center",
          maxWidth: 700,
          marginBottom: 40,
          lineHeight: 1.2,
        }}
      >
        {contest.name}
      </h1>

      {/* Big countdown */}
      <div style={{ textAlign: "center", marginBottom: 12 }}>
        <span
          style={{
            display: "block",
            fontFamily: "var(--font-mono)",
            fontSize: "0.75rem",
            color: "var(--text-muted)",
            letterSpacing: "0.12em",
            marginBottom: 8,
            textTransform: "uppercase",
          }}
        >
          {isLive ? "ends in" : "starts in"}
        </span>
        <div>{renderDigit(timeStr)}</div>
      </div>

      {/* Pulsing ring around countdown when urgent */}
      {cd.isUrgent && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            width: "min(500px, 80vw)",
            height: "min(200px, 30vw)",
            borderRadius: "50%",
            border: "1px solid rgba(255,193,69,0.2)",
            animation: "pulse-ring 2s ease-out infinite",
            pointerEvents: "none",
          }}
        />
      )}

      {/* CTA */}
      <div style={{ display: "flex", gap: 12, marginTop: 32, flexWrap: "wrap", justifyContent: "center" }}>
        {popupBlocked ? (
          <a
            href={contest.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-magnetic"
            style={{
              fontSize: "1.1rem",
              padding: "14px 28px",
              animation: "pulse-ring 1.5s ease-out infinite",
              boxShadow: "0 0 40px rgba(255,193,69,0.3)",
            }}
          >
            Go, bro! →
          </a>
        ) : (
          <button
            onClick={handleOpen}
            className="btn-magnetic"
            style={{ fontSize: "1rem", padding: "12px 24px" }}
          >
            <ExternalLink size={16} aria-hidden="true" />
            Open Contest
          </button>
        )}
      </div>

      {/* Calm focus message */}
      <p
        style={{
          marginTop: 32,
          fontFamily: "var(--font-mono)",
          fontSize: "0.75rem",
          color: "var(--text-muted)",
          textAlign: "center",
        }}
      >
        Stay calm. Read the problem carefully. You got this. 🎯
      </p>

      <style>{`
        @keyframes pulse-ring {
          0%   { transform: scale(1); opacity: 0.5; }
          100% { transform: scale(1.4); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
