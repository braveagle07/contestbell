"use client";

import { useRef, useEffect } from "react";
import { Contest } from "@/app/types";
import {
  formatDisplayTime,
  formatDuration,
  googleCalendarUrl,
  downloadICS,
} from "@/lib/utils";
import { useNow } from "@/lib/now";
import PlatformLogo from "./PlatformLogo";
import CountdownDisplay from "./CountdownDisplay";
import { CalendarPlus, Download, ExternalLink, Maximize2 } from "lucide-react";

interface HeroCardProps {
  contest: Contest;
  reason?: string | null;
  tz: string;
  onContestMode: (c: Contest) => void;
}

export default function HeroCard({ contest, reason, tz, onContestMode }: HeroCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLAnchorElement>(null);
  const rafRef = useRef<number | null>(null);
  const targetTilt = useRef({ rx: 0, ry: 0 });
  const currentTilt = useRef({ rx: 0, ry: 0 });

  const nowMs = useNow();
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);
  const isLive = nowMs !== null && nowMs >= startMs && nowMs < endMs;
  const isEstimated = contest.confidence === "estimated";

  // 3D tilt via RAF (no layout thrash)
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!mq.matches) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    const onMove = (e: MouseEvent) => {
      const rect = card.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / (rect.width / 2);
      const dy = (e.clientY - cy) / (rect.height / 2);
      targetTilt.current = { rx: dy * -6, ry: dx * 6 };
    };

    const onLeave = () => {
      targetTilt.current = { rx: 0, ry: 0 };
    };

    const animate = () => {
      const t = currentTilt.current;
      const g = targetTilt.current;
      t.rx += (g.rx - t.rx) * 0.1;
      t.ry += (g.ry - t.ry) * 0.1;
      card.style.transform = `perspective(800px) rotateX(${t.rx.toFixed(3)}deg) rotateY(${t.ry.toFixed(3)}deg)`;
      rafRef.current = requestAnimationFrame(animate);
    };

    card.addEventListener("mousemove", onMove, { passive: true });
    card.addEventListener("mouseleave", onLeave, { passive: true });
    rafRef.current = requestAnimationFrame(animate);

    return () => {
      card.removeEventListener("mousemove", onMove);
      card.removeEventListener("mouseleave", onLeave);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Magnetic button
  useEffect(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!mq.matches) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let btnRaf: number | null = null;
    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };

    const onMove = (e: MouseEvent) => {
      const rect = btn.getBoundingClientRect();
      target.x = (e.clientX - (rect.left + rect.width / 2)) * 0.35;
      target.y = (e.clientY - (rect.top + rect.height / 2)) * 0.35;
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
    };

    const animate = () => {
      current.x += (target.x - current.x) * 0.18;
      current.y += (target.y - current.y) * 0.18;
      btn.style.transform = `translate(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px)`;
      btnRaf = requestAnimationFrame(animate);
    };

    btn.addEventListener("mousemove", onMove, { passive: true });
    btn.addEventListener("mouseleave", onLeave, { passive: true });
    btnRaf = requestAnimationFrame(animate);

    return () => {
      btn.removeEventListener("mousemove", onMove);
      btn.removeEventListener("mouseleave", onLeave);
      if (btnRaf !== null) cancelAnimationFrame(btnRaf);
    };
  }, []);

  return (
    <div
      ref={cardRef}
      className="hero-card"
      style={{ willChange: "transform" }}
    >
      {/* Back layer (parallax depth) */}
      <div className="layer-back" style={{ position: "relative" }}>
        {/* Amber accent mark */}
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: 60,
            height: 60,
            borderRadius: "0 10px 0 60px",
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
            style={{ color: "var(--text-muted)", fontFamily: "var(--font-heading)", letterSpacing: "0.12em" }}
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

        {/* Contest name */}
        <h2
          className="font-heading mb-5 leading-tight"
          style={{
            fontFamily: "var(--font-heading)",
            fontSize: "clamp(1.1rem, 3vw, 1.6rem)",
            fontWeight: 700,
            color: "var(--text-primary)",
            maxWidth: "70%",
          }}
        >
          {contest.name}
        </h2>
      </div>

      {/* Front layer */}
      <div className="layer-front">
        {/* Countdown — big */}
        <div className="mb-5">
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

        {/* Meta row */}
        <div
          className="flex flex-wrap gap-x-6 gap-y-1 mb-6 font-mono text-sm"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <span style={{ color: "var(--text-muted)" }}>
            <span style={{ color: "var(--text-secondary)" }}>{formatDisplayTime(startMs, tz)}</span>
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            Duration:{" "}
            <span style={{ color: "var(--text-secondary)" }}>{formatDuration(contest.durationSec)}</span>
          </span>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-3 items-center">
          <button
            className="btn-magnetic"
            onClick={() => onContestMode(contest)}
            aria-label={`Focus Mode — ${contest.name}`}
          >
            <Maximize2 size={13} aria-hidden="true" />
            Focus Mode
          </button>
          <a
            ref={btnRef}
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
      </div>
    </div>
  );
}
