"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { m, AnimatePresence } from "motion/react";
import { AlertTriangle, ChevronLeft, ChevronRight, Compass, ZoomIn, ZoomOut } from "lucide-react";
import type { Contest } from "@/app/types";
import {
  contestToSlug,
  findClashingContests,
  isShortContest,
} from "@/lib/contest-slug";
import { ALL_PLATFORMS } from "@/lib/platforms";
import { SPRINGS } from "@/lib/motion";
import {
  formatDateOnly,
  formatDisplayTime,
  formatDuration,
  formatTimeOnly,
} from "@/lib/utils";
import CountdownDisplay from "./CountdownDisplay";
import PlatformLogo from "./PlatformLogo";
import ReminderControl from "./ReminderControl";

type ZoomLevel = "24h" | "7d" | "30d";

const ZOOM_HOURS: Record<ZoomLevel, number> = {
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

const ZOOM_ORDER: readonly ZoomLevel[] = ["24h", "7d", "30d"];

const PLATFORM_LANE_COLOR: Record<string, string> = {
  Codeforces: "#FFC145",
  CodeChef: "#E08E45",
  LeetCode: "#FFA116",
  AtCoder: "#60A5FA",
  HackerRank: "#34D399",
  HackerEarth: "#A78BFA",
  TopCoder: "#F472B6",
  GeeksforGeeks: "#2F8D46",
  "Cups.online": "#38BDF8",
};

interface TimeRibbonProps {
  contests: Contest[];
  tz: string;
  nowMs: number | null;
  highlightedContestId: string | null;
  onHoverContest: (id: string | null) => void;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
}

export default function TimeRibbon({
  contests,
  tz,
  nowMs,
  highlightedContestId,
  onHoverContest,
  notifScheduled,
  onScheduleNotif,
}: TimeRibbonProps) {
  const [zoom, setZoom] = useState<ZoomLevel>("7d");
  const [scrubPx, setScrubPx] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(960);
  const [focusedContestId, setFocusedContestId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startScrub: number;
    lastX: number;
    lastTs: number;
    velocityPxMs: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startScrub: 0,
    lastX: 0,
    lastTs: 0,
    velocityPxMs: 0,
    moved: false,
  });
  const inertiaRaf = useRef<number | null>(null);
  const pinchDistRef = useRef<number | null>(null);

  // Measure viewport cleanly via ResizeObserver (no layout reads during scrub frames)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setViewportWidth(w);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const effectiveNow = useMemo(() => {
    if (nowMs !== null) return nowMs;
    if (contests.length > 0) return contests[0].startMs;
    return 0;
  }, [nowMs, contests]);

  const isMobile = viewportWidth < 640;
  const playheadX = isMobile ? 28 : Math.round(Math.min(110, viewportWidth * 0.12));
  const spanMs = ZOOM_HOURS[zoom] * 3600 * 1000;
  const spanWidthPx = Math.max(320, viewportWidth - playheadX - 24);
  const pxPerMs = spanWidthPx / spanMs;

  // Max scrub distance covers up to 35 days ahead (or full filtered contest horizon)
  const maxFutureMs = Math.max(
    spanMs,
    ...contests.map((c) => Math.max(0, c.endMs - effectiveNow))
  );
  const maxScrubPx = Math.max(240, maxFutureMs * pxPerMs);
  const minScrubPx = -Math.round(playheadX * 1.5);

  const clampScrub = useCallback(
    (next: number) => Math.max(minScrubPx, Math.min(maxScrubPx, next)),
    [minScrubPx, maxScrubPx]
  );

  const stopInertia = useCallback(() => {
    if (inertiaRaf.current !== null) {
      cancelAnimationFrame(inertiaRaf.current);
      inertiaRaf.current = null;
    }
  }, []);

  useEffect(() => stopInertia, [stopInertia]);

  // Visible lanes ordered consistently by ALL_PLATFORMS
  const visibleContests = useMemo(
    () =>
      contests.filter(
        (c) => c.endMs > effectiveNow && c.startMs <= effectiveNow + 32 * 86400_000
      ),
    [contests, effectiveNow]
  );

  const lanes = useMemo(() => {
    const present = new Set(visibleContests.map((c) => c.platform));
    const ordered = [
      ...ALL_PLATFORMS.filter((p) => present.has(p)),
      ...Array.from(present).filter((p) => !(ALL_PLATFORMS as readonly string[]).includes(p)),
    ];
    return ordered.length > 0 ? ordered : ["Codeforces", "LeetCode", "CodeChef"];
  }, [visibleContests]);

  // Map contest id -> clashing contest names
  const clashMap = useMemo(() => {
    const map = new Map<string, Contest[]>();
    for (const c of visibleContests) {
      const clashes = findClashingContests(c, visibleContests);
      if (clashes.length > 0) map.set(c.id, clashes);
    }
    return map;
  }, [visibleContests]);

  // Vertical clash highlight intervals across the axis
  const clashBands = useMemo(() => {
    const shortOnes = visibleContests.filter((c) => isShortContest(c));
    const intervals: { startMs: number; endMs: number }[] = [];
    for (let i = 0; i < shortOnes.length; i++) {
      for (let j = i + 1; j < shortOnes.length; j++) {
        const a = shortOnes[i];
        const b = shortOnes[j];
        const ovStart = Math.max(a.startMs, b.startMs);
        const ovEnd = Math.min(a.endMs, b.endMs);
        if (ovEnd > ovStart) {
          intervals.push({ startMs: ovStart, endMs: ovEnd });
        }
      }
    }
    return intervals;
  }, [visibleContests]);

  // Time grid ticks in user's timezone
  const ticks = useMemo(() => {
    if (effectiveNow === 0) return [];
    const list: { offsetMs: number; label: string; isDay: boolean }[] = [];
    if (zoom === "24h") {
      // Every 3 hours from effectiveNow rounded up to next 3h boundary
      const stepMs = 3 * 3600_000;
      const firstTick = Math.ceil(effectiveNow / stepMs) * stepMs;
      for (let t = firstTick; t <= effectiveNow + 48 * 3600_000; t += stepMs) {
        list.push({
          offsetMs: t - effectiveNow,
          label: formatTimeOnly(t, tz).replace(/\s+[A-Z0-9+-]+$/, ""),
          isDay: new Date(t).getHours() === 0,
        });
      }
    } else if (zoom === "7d") {
      const stepMs = 24 * 3600_000;
      const firstTick = Math.ceil(effectiveNow / stepMs) * stepMs;
      for (let t = firstTick; t <= effectiveNow + 14 * stepMs; t += stepMs) {
        list.push({
          offsetMs: t - effectiveNow,
          label: formatDateOnly(t, tz),
          isDay: true,
        });
      }
    } else {
      const stepMs = 3 * 24 * 3600_000;
      const firstTick = Math.ceil(effectiveNow / stepMs) * stepMs;
      for (let t = firstTick; t <= effectiveNow + 35 * 86400_000; t += stepMs) {
        list.push({
          offsetMs: t - effectiveNow,
          label: formatDateOnly(t, tz),
          isDay: true,
        });
      }
    }
    return list;
  }, [effectiveNow, zoom, tz]);

  const changeZoom = useCallback(
    (nextZoom: ZoomLevel) => {
      stopInertia();
      setZoom(nextZoom);
      setScrubPx(0);
    },
    [stopInertia]
  );

  const stepZoom = useCallback(
    (dir: -1 | 1) => {
      const idx = ZOOM_ORDER.indexOf(zoom);
      const next = ZOOM_ORDER[Math.max(0, Math.min(ZOOM_ORDER.length - 1, idx + dir))];
      if (next !== zoom) changeZoom(next);
    },
    [zoom, changeZoom]
  );

  // Pointer drag + velocity inertia
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    stopInertia();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startScrub: scrubPx,
      lastX: e.clientX,
      lastTs: performance.now(),
      velocityPxMs: 0,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 4) dragRef.current.moved = true;
    const now = performance.now();
    const dt = Math.max(8, now - dragRef.current.lastTs);
    dragRef.current.velocityPxMs = (dragRef.current.lastX - e.clientX) / dt;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastTs = now;
    setScrubPx(clampScrub(dragRef.current.startScrub - dx));
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let v = dragRef.current.velocityPxMs * 16; // px per frame
    if (Math.abs(v) < 0.8) return;

    const tickInertia = () => {
      if (document.visibilityState !== "visible") {
        stopInertia();
        return;
      }
      v *= 0.91;
      setScrubPx((prev) => clampScrub(prev + v));
      if (Math.abs(v) > 0.35) {
        inertiaRaf.current = requestAnimationFrame(tickInertia);
      } else {
        inertiaRaf.current = null;
      }
    };
    inertiaRaf.current = requestAnimationFrame(tickInertia);
  };

  // Horizontal trackpad / shift+wheel scrub + ctrlKey zoom
  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      stepZoom(e.deltaY > 0 ? 1 : -1);
      return;
    }
    const horizontalDelta =
      Math.abs(e.deltaX) > Math.abs(e.deltaY)
        ? e.deltaX
        : e.shiftKey
        ? e.deltaY
        : 0;
    if (horizontalDelta !== 0) {
      e.preventDefault();
      stopInertia();
      setScrubPx((prev) => clampScrub(prev + horizontalDelta));
    }
  };

  // Touch pinch-to-zoom support
  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2) {
      pinchDistRef.current = null;
      return;
    }
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    if (pinchDistRef.current !== null) {
      const diff = dist - pinchDistRef.current;
      if (diff > 36) {
        stepZoom(-1); // pinch out -> zoom in (24h)
        pinchDistRef.current = dist;
      } else if (diff < -36) {
        stepZoom(1); // pinch in -> zoom out (30d)
        pinchDistRef.current = dist;
      }
    } else {
      pinchDistRef.current = dist;
    }
  };

  // Keyboard scrub + zoom
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLAnchorElement || e.target instanceof HTMLButtonElement) {
      if (e.key === "Escape") setFocusedContestId(null);
      return;
    }
    const step = e.shiftKey ? 180 : 56;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setScrubPx((prev) => clampScrub(prev + step));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setScrubPx((prev) => clampScrub(prev - step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setScrubPx(0);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      stepZoom(-1);
    } else if (e.key === "-") {
      e.preventDefault();
      stepZoom(1);
    }
  };

  const activePillContest = useMemo(() => {
    const id = focusedContestId ?? highlightedContestId;
    if (!id) return null;
    return visibleContests.find((c) => c.id === id) ?? null;
  }, [focusedContestId, highlightedContestId, visibleContests]);

  const activePillClashes = activePillContest
    ? clashMap.get(activePillContest.id) ?? []
    : [];

  return (
    <section
      className="time-ribbon"
      aria-label="Contest Time Ribbon"
      onKeyDown={onKeyDown}
    >
      {/* Controls bar */}
      <div className="ribbon-header">
        <div className="flex items-center gap-2 min-w-0">
          <span className="ribbon-title">Time Ribbon</span>
          <span className="ribbon-sub hidden sm:inline">
            {clashBands.length > 0
              ? `${clashBands.length} overlap${clashBands.length > 1 ? "s" : ""} highlighted`
              : "Drag, wheel, or use ←/→ arrows to scrub"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {Math.abs(scrubPx) > 12 && (
            <button
              type="button"
              onClick={() => setScrubPx(0)}
              className="chip !min-h-[28px] !px-2 text-[11px] font-mono"
              aria-label="Jump timeline back to Now"
            >
              <Compass size={12} aria-hidden="true" />
              Now
            </button>
          )}

          <button
            type="button"
            className="btn-icon !w-[28px] !h-[28px]"
            onClick={() => setScrubPx((p) => clampScrub(p - 120))}
            aria-label="Scrub timeline earlier"
            title="Scrub left"
          >
            <ChevronLeft size={13} />
          </button>
          <button
            type="button"
            className="btn-icon !w-[28px] !h-[28px]"
            onClick={() => setScrubPx((p) => clampScrub(p + 120))}
            aria-label="Scrub timeline later"
            title="Scrub right"
          >
            <ChevronRight size={13} />
          </button>

          <div
            className="inline-flex items-center gap-1 ml-1"
            role="group"
            aria-label="Timeline zoom level"
          >
            <button
              type="button"
              className="btn-icon !w-[28px] !h-[28px] hidden sm:inline-flex"
              onClick={() => stepZoom(-1)}
              disabled={zoom === "24h"}
              aria-label="Zoom in timeline"
              title="Zoom in"
            >
              <ZoomIn size={12} />
            </button>
            {ZOOM_ORDER.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => changeZoom(z)}
                aria-pressed={zoom === z}
                className={`chip !min-h-[28px] !px-2.5 text-[11px] font-mono ${
                  zoom === z ? "active" : ""
                }`}
              >
                {z}
              </button>
            ))}
            <button
              type="button"
              className="btn-icon !w-[28px] !h-[28px] hidden sm:inline-flex"
              onClick={() => stepZoom(1)}
              disabled={zoom === "30d"}
              aria-label="Zoom out timeline"
              title="Zoom out"
            >
              <ZoomOut size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal scrubbable viewport (mobile becomes swipeable strip cleanly within viewport) */}
      <div
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label={`Timeline axis at ${zoom} zoom. Use Left and Right arrow keys to scrub, Home for Now.`}
        className="ribbon-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={onWheel}
        onTouchMove={onTouchMove}
        onTouchEnd={() => {
          pinchDistRef.current = null;
        }}
      >
        {/* Fixed "now" playhead */}
        <div
          className="ribbon-playhead"
          style={{ left: playheadX }}
          aria-hidden="true"
        >
          <span className="ribbon-playhead-badge">NOW</span>
        </div>

        {/* Transformed timeline world */}
        <div
          className="ribbon-world"
          style={{
            transform: `translate3d(${-scrubPx}px, 0, 0)`,
            height: Math.max(120, lanes.length * 40 + 30),
          }}
        >
          {/* Time axis ticks */}
          <div className="ribbon-axis" aria-hidden="true">
            {ticks.map((tick, idx) => {
              const x = playheadX + tick.offsetMs * pxPerMs;
              return (
                <div
                  key={`${tick.offsetMs}-${idx}`}
                  className="ribbon-tick"
                  style={{ transform: `translate3d(${x}px, 0, 0)` }}
                >
                  <span className="ribbon-tick-label">{tick.label}</span>
                </div>
              );
            })}
          </div>

          {/* Overlap clash vertical highlight bands */}
          {clashBands.map((band, i) => {
            const left = playheadX + (band.startMs - effectiveNow) * pxPerMs;
            const width = Math.max(8, (band.endMs - band.startMs) * pxPerMs);
            return (
              <div
                key={`clash-${band.startMs}-${i}`}
                className="ribbon-clash-band"
                aria-hidden="true"
                style={{
                  transform: `translate3d(${left}px, 24px, 0)`,
                  width,
                  height: lanes.length * 40,
                }}
              />
            );
          })}

          {/* Platform lanes + contest pills */}
          {lanes.map((platform, laneIdx) => {
            const laneContests = visibleContests.filter((c) => c.platform === platform);
            const laneColor = PLATFORM_LANE_COLOR[platform] ?? "#FFC145";
            const topY = 26 + laneIdx * 40;

            return (
              <div
                key={platform}
                className="ribbon-lane"
                style={{
                  transform: `translate3d(0, ${topY}px, 0)`,
                  ["--lane-color" as string]: laneColor,
                }}
              >
                <span className="ribbon-lane-label" aria-hidden="true">
                  {platform}
                </span>

                {laneContests.map((contest) => {
                  const slug = contestToSlug(contest);
                  const rawLeft = playheadX + (contest.startMs - effectiveNow) * pxPerMs;
                  const rawWidth = contest.durationSec * 1000 * pxPerMs;
                  const width = Math.max(isMobile ? 84 : 44, Math.min(rawWidth, 560));
                  const clashes = clashMap.get(contest.id) ?? [];
                  const hasClash = clashes.length > 0;
                  const isHighlighted = highlightedContestId === contest.id;
                  const isFocused = focusedContestId === contest.id;
                  const timeDesc = formatDisplayTime(contest.startMs, tz);
                  const durDesc = formatDuration(contest.durationSec);
                  const clashDesc = hasClash
                    ? `, overlaps with ${clashes.map((x) => x.name).join(", ")}`
                    : "";

                  return (
                    <Link
                      key={contest.id}
                      href={`/contests/${slug}`}
                      transitionTypes={["nav-forward"]}
                      onClick={(e) => {
                        if (dragRef.current.moved) e.preventDefault();
                      }}
                      onMouseEnter={() => onHoverContest(contest.id)}
                      onMouseLeave={() => onHoverContest(null)}
                      onFocus={() => {
                        setFocusedContestId(contest.id);
                        onHoverContest(contest.id);
                      }}
                      onBlur={() => {
                        setFocusedContestId((prev) =>
                          prev === contest.id ? null : prev
                        );
                        onHoverContest(null);
                      }}
                      className={`ribbon-pill ${hasClash ? "is-clash" : ""} ${
                        isHighlighted || isFocused ? "is-active" : ""
                      }`}
                      data-contest-id={contest.id}
                      style={{
                        transform: `translate3d(${rawLeft}px, 0, 0)`,
                        width,
                        borderColor: hasClash
                          ? "var(--clash-border)"
                          : isHighlighted || isFocused
                          ? laneColor
                          : undefined,
                      }}
                      aria-label={`${contest.platform} ${contest.name}, ${timeDesc}, duration ${durDesc}${clashDesc}`}
                    >
                      <span
                        className="ribbon-pill-dot"
                        style={{ background: laneColor }}
                        aria-hidden="true"
                      />
                      <span className="ribbon-pill-text">{contest.name}</span>
                      {hasClash && (
                        <AlertTriangle
                          size={11}
                          className="flex-shrink-0 text-[var(--text-amber)]"
                          aria-hidden="true"
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Focused / Hovered pill expansion tray: shows live countdown + Remind me */}
      <AnimatePresence initial={false}>
        {activePillContest && (
          <m.div
            key={activePillContest.id}
            initial={{ opacity: 0.92, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={SPRINGS.snappy}
            className="ribbon-focus-bar"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <PlatformLogo platform={activePillContest.platform} size={28} />
              <div className="min-w-0">
                <p
                  className="text-xs font-semibold truncate"
                  style={{ color: "var(--text-primary)", fontFamily: "var(--font-heading)" }}
                >
                  {activePillContest.name}
                </p>
                <p className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                  {formatDisplayTime(activePillContest.startMs, tz)} ·{" "}
                  {formatDuration(activePillContest.durationSec)}
                  {activePillClashes.length > 0 && (
                    <span className="ml-2 text-[var(--text-amber)]">
                      · Clashes with {activePillClashes.map((c) => c.platform).join(", ")}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-shrink-0">
              <CountdownDisplay
                targetMs={
                  effectiveNow >= activePillContest.startMs &&
                  effectiveNow < activePillContest.endMs
                    ? activePillContest.endMs
                    : activePillContest.startMs
                }
                className="text-xs font-semibold"
                showRing
                ringSize={15}
              />
              <ReminderControl
                contest={activePillContest}
                isScheduled={notifScheduled.has(activePillContest.id)}
                onScheduleNotif={onScheduleNotif}
                variant="button"
              />
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
}
