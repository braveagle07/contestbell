"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  ExternalLink,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Timer,
  X,
} from "lucide-react";
import { Contest } from "@/app/types";
import { computeCountdown, formatDisplayTime, formatDuration } from "@/lib/utils";
import { useNow } from "@/lib/now";
import PlatformLogo from "./PlatformLogo";

interface ContestModeProps {
  contest: Contest;
  tz?: string;
  onClose: () => void;
  onBellStrike?: () => void;
}

interface DocPipWindow {
  document: Document;
  close: () => void;
  closed: boolean;
  addEventListener: (type: string, cb: () => void) => void;
}

interface DocPipGlobal {
  requestWindow?: (opts?: { width?: number; height?: number }) => Promise<DocPipWindow>;
}

function formatClockHMS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function ContestMode({
  contest,
  tz = "Asia/Kolkata",
  onClose,
  onBellStrike,
}: ContestModeProps) {
  const startMs = contest.startMs ?? Date.parse(contest.startTime);
  const endMs = contest.endMs ?? Date.parse(contest.endTime);
  const nowMs = useNow();

  const overlayRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const hasAutoOpened = useRef(false);
  const hasStruck = useRef(false);
  const pipWinRef = useRef<DocPipWindow | null>(null);

  const [popupBlocked, setPopupBlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipOpen, setPipOpen] = useState(false);
  const [openedAtMs, setOpenedAtMs] = useState<number | null>(null);

  // Detect Document Picture-in-Picture support client-side only
  const [pipSupported, setPipSupported] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const effectiveNow = nowMs ?? startMs - 1;
  const isLive = nowMs !== null && effectiveNow >= startMs && effectiveNow < endMs;
  const isFinalTenSeconds =
    nowMs !== null && !isLive && startMs - effectiveNow > 0 && startMs - effectiveNow <= 10_000;

  const targetMs = isLive ? endMs : startMs;
  const cd = computeCountdown(targetMs, effectiveNow);

  const elapsedSec = isLive ? Math.max(0, Math.floor((effectiveNow - startMs) / 1000)) : 0;
  const durationTotalMs = Math.max(1000, endMs - startMs);
  const liveProgressPct = isLive
    ? Math.max(0, Math.min(100, ((effectiveNow - startMs) / durationTotalMs) * 100))
    : 0;

  const sessionFocusSec = useMemo(() => {
    if (nowMs === null || openedAtMs === null) return 0;
    return Math.max(0, Math.floor((nowMs - openedAtMs) / 1000));
  }, [nowMs, openedAtMs]);

  // Ambient focus intensity 0..1
  const focusTension = isLive
    ? 1
    : isFinalTenSeconds
    ? 0.96
    : cd.isUrgent
    ? 0.72
    : 0.25;

  // Capture session open timestamp + capabilities safely on client mount
  useEffect(() => {
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      setOpenedAtMs(Date.now());
      const docPip = (window as unknown as { documentPictureInPicture?: DocPipGlobal })
        .documentPictureInPicture;
      setPipSupported(Boolean(docPip?.requestWindow));
    }, 0);

    return () => {
      clearTimeout(t);
      prevFocusRef.current?.focus?.();
    };
  }, []);

  // Screen Wake Lock while open (feature-detected)
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
      if (document.visibilityState !== "visible") return;
      try {
        const wl = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void wl.release().catch(() => {});
          return;
        }
        sentinel = wl;
        setWakeLockActive(true);
      } catch {
        // Ignore if denied/unsupported in headless or restricted contexts
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  // Track Fullscreen API state + exit fullscreen cleanly when closing
  useEffect(() => {
    const rootEl = overlayRef.current;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      if (rootEl && document.fullscreenElement === rootEl) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // At T-0: fire bell strike callback + attempt contest tab open (with popup-block CTA fallback)
  useEffect(() => {
    if (nowMs === null) return;
    if (!hasStruck.current && nowMs >= startMs && nowMs < endMs) {
      hasStruck.current = true;
      onBellStrike?.();
    }
    if (!hasAutoOpened.current && nowMs >= startMs && nowMs < startMs + 5000) {
      hasAutoOpened.current = true;
      const win = window.open(contest.url, "_blank", "noopener,noreferrer");
      if (!win) {
        const t = setTimeout(() => setPopupBlocked(true), 0);
        return () => clearTimeout(t);
      }
    }
  }, [nowMs, startMs, endMs, contest.url, onBellStrike]);

  // Escape exits + Focus trap inside modal
  useEffect(() => {
    const root = overlayRef.current;
    if (!root) return;

    const getFocusable = () =>
      Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.hasAttribute("disabled"));

    // Move initial focus inside dialog
    const initialTimer = setTimeout(() => {
      const focusables = getFocusable();
      focusables[0]?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab") {
        const focusables = getFocusable();
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !root.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !root.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(initialTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  // Sync Document Picture-in-Picture window text cleanly while open
  useEffect(() => {
    const win = pipWinRef.current;
    if (!win || win.closed) return;
    const statusEl = win.document.getElementById("cb-pip-status");
    const clockEl = win.document.getElementById("cb-pip-clock");
    if (statusEl) {
      statusEl.textContent = isLive ? "LIVE · ELAPSED" : "STARTS IN";
    }
    if (clockEl) {
      clockEl.textContent = isLive
        ? `${formatClockHMS(elapsedSec)} (${cd.text} left)`
        : nowMs === null
        ? "--:--"
        : cd.text;
    }
  }, [pipOpen, isLive, elapsedSec, cd.text, nowMs]);

  useEffect(() => {
    return () => {
      if (pipWinRef.current && !pipWinRef.current.closed) {
        pipWinRef.current.close();
      }
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = overlayRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Fallback fixed overlay remains active seamlessly
    }
  }, []);

  const handleOpenContest = useCallback(() => {
    const win = window.open(contest.url, "_blank", "noopener,noreferrer");
    if (!win) setPopupBlocked(true);
    else setPopupBlocked(false);
  }, [contest.url]);

  const handleTogglePip = useCallback(async () => {
    if (pipWinRef.current && !pipWinRef.current.closed) {
      pipWinRef.current.close();
      pipWinRef.current = null;
      setPipOpen(false);
      return;
    }
    const docPip = (window as unknown as { documentPictureInPicture?: DocPipGlobal })
      .documentPictureInPicture;
    if (!docPip?.requestWindow) return;

    try {
      const pipWin = await docPip.requestWindow({ width: 320, height: 170 });
      pipWinRef.current = pipWin;
      const body = pipWin.document.body;
      body.style.cssText =
        "margin:0;padding:16px;font-family:system-ui,sans-serif;background:#0E1116;color:#FAF7F0;display:flex;flex-direction:column;justify-content:center;gap:6px;";
      const nameDiv = pipWin.document.createElement("div");
      nameDiv.textContent = `${contest.platform} · ${contest.name}`;
      nameDiv.style.cssText =
        "font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#FAF7F0;";
      const statusDiv = pipWin.document.createElement("div");
      statusDiv.id = "cb-pip-status";
      statusDiv.style.cssText =
        "font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#FFC145;font-family:monospace;";
      const clockDiv = pipWin.document.createElement("div");
      clockDiv.id = "cb-pip-clock";
      clockDiv.style.cssText =
        "font-size:28px;font-weight:700;font-variant-numeric:tabular-nums;font-family:monospace;";
      body.append(nameDiv, statusDiv, clockDiv);
      pipWin.addEventListener("pagehide", () => {
        pipWinRef.current = null;
        setPipOpen(false);
      });
      setPipOpen(true);
    } catch {
      // Ignore user cancellation
    }
  }, [contest.name, contest.platform]);

  const timeDisplay =
    nowMs === null ? "--:--:--" : isLive ? formatClockHMS(elapsedSec) : cd.text;

  // Giant seconds ring geometry
  const ringDim = 228;
  const strokeW = 3;
  const radius = (ringDim - strokeW * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const secProgress = isLive
    ? Math.max(0, Math.min(1, liveProgressPct / 100))
    : Math.max(0, Math.min(1, cd.secs / 60));
  const dashOffset = circumference * (1 - secProgress);

  const modalMarkup = (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Focus mode: ${contest.name}`}
      className={`focus-surface ${isFinalTenSeconds ? "is-final-10s" : ""} ${
        isLive ? "is-live" : ""
      }`}
      style={{ ["--focus-tension" as string]: focusTension.toFixed(2) }}
    >
      {/* Ambient backdrop glow synced with --focus-tension */}
      <div className="focus-ambient" aria-hidden="true" />

      {/* Top utility bar */}
      <div className="focus-topbar">
        <div className="focus-chip-meta">
          <Timer size={13} aria-hidden="true" />
          <span>Focus: {formatClockHMS(sessionFocusSec)}</span>
          {wakeLockActive && <span className="hidden sm:inline">· Screen awake</span>}
        </div>

        <div className="flex items-center gap-2">
          {pipSupported && (
            <button
              type="button"
              onClick={() => void handleTogglePip()}
              className="focus-control-btn"
              aria-label={pipOpen ? "Close PiP mini timer" : "Mini timer Picture-in-Picture"}
            >
              <PictureInPicture2 size={13} aria-hidden="true" />
              <span className="hidden sm:inline">{pipOpen ? "Close PiP" : "Mini timer"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="focus-control-btn"
            aria-label={isFullscreen ? "Windowed mode" : "Fullscreen mode"}
          >
            {isFullscreen ? (
              <Minimize2 size={13} aria-hidden="true" />
            ) : (
              <Maximize2 size={13} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? "Windowed" : "Fullscreen"}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="focus-control-btn"
            aria-label="Exit focus mode"
          >
            <X size={13} aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Center hero focus column */}
      <div className="focus-center">
        {/* Platform header */}
        <div className="flex items-center gap-2.5 mb-3">
          <PlatformLogo platform={contest.platform} size={28} />
          <span className="focus-platform">{contest.platform}</span>
          {contest.confidence === "estimated" && (
            <span className="focus-est-badge">EST.</span>
          )}
        </div>

        <h1 className="focus-title">{contest.name}</h1>

        <p className="focus-schedule">
          {formatDisplayTime(startMs, tz)} · {formatDuration(contest.durationSec)}
        </p>

        {/* Giant countdown + thin seconds ring */}
        <div className="focus-dial-wrap">
          <svg
            width={ringDim}
            height={ringDim}
            viewBox={`0 0 ${ringDim} ${ringDim}`}
            className="focus-ring-svg"
            aria-hidden="true"
          >
            <circle
              cx={ringDim / 2}
              cy={ringDim / 2}
              r={radius}
              fill="none"
              className="focus-ring-track"
              strokeWidth={strokeW}
            />
            <circle
              cx={ringDim / 2}
              cy={ringDim / 2}
              r={radius}
              fill="none"
              className="focus-ring-arc"
              strokeWidth={strokeW}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>

          <div className="focus-dial-inner">
            <span className="focus-status-label">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5">
                  <Bell size={12} aria-hidden="true" />
                  LIVE · ELAPSED
                </span>
              ) : isFinalTenSeconds ? (
                "FINAL SECONDS"
              ) : (
                "STARTS IN"
              )}
            </span>

            <div
              role="timer"
              className="focus-clock"
              aria-live="off"
              aria-label={
                isLive ? `Live elapsed ${timeDisplay}` : `Countdown: ${timeDisplay}`
              }
            >
              {timeDisplay}
            </div>

            {isLive && (
              <span className="focus-live-remaining">
                {cd.isOver ? "Ending now" : `${cd.text} remaining`}
              </span>
            )}
          </div>
        </div>

        {/* Live progress bar when live */}
        {isLive && (
          <div className="focus-progress-wrap" aria-label={`Contest progress ${Math.round(liveProgressPct)}%`}>
            <div className="focus-progress-track">
              <div
                className="focus-progress-fill"
                style={{ width: `${liveProgressPct.toFixed(1)}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary CTA: pulsing Go when live or popup blocked, Open contest otherwise */}
        <div className="focus-cta-row">
          {isLive || popupBlocked ? (
            <a
              href={contest.url}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-go-btn"
              aria-label={`Go to ${contest.name} on ${contest.platform}`}
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>Go</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={handleOpenContest}
              className="focus-open-btn"
              aria-label={`Open contest ${contest.name} on ${contest.platform}`}
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>Open contest</span>
            </button>
          )}
        </div>

        <p className="focus-hint">
          {popupBlocked
            ? "Popup was blocked by your browser — use Go above to launch."
            : isLive
            ? "Round is live now. Stay locked in."
            : "Press Esc anytime to return to the schedule."}
        </p>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalMarkup;
  return createPortal(modalMarkup, document.body);
}
