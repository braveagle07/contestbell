"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { m, AnimatePresence } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Contest } from "@/app/types";
import {
  contestToSlug,
  findClashingContests,
  isShortContest,
} from "@/lib/contest-slug";
import { ALL_PLATFORMS } from "@/lib/platforms";
import { SPRINGS } from "@/lib/motion";
import {
  PLATFORM_COLORS,
  type TimelineZoom,
  addDaysToDateKey,
  getTimelineRange,
  packLaneSubRows,
  stepSelectedDate,
  tzLocalMidnightToUtcMs,
} from "@/lib/timeline";
import {
  formatDateOnly,
  formatDisplayTime,
  formatDuration,
  formatTimeOnly,
  getDateStringInTz,
} from "@/lib/utils";
import CountdownDisplay from "./CountdownDisplay";
import PlatformLogo from "./PlatformLogo";
import ReminderControl from "./ReminderControl";

const ZOOM_ORDER: readonly TimelineZoom[] = ["24h", "7d", "30d"];

interface TimeRibbonProps {
  contests: Contest[];
  tz: string;
  nowMs: number | null;
  selectedDate?: string;
  onSelectDate?: (dateKey: string) => void;
  highlightedContestId: string | null;
  onHoverContest: (id: string | null) => void;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
}

export default function TimeRibbon({
  contests,
  tz,
  nowMs,
  selectedDate: propSelectedDate,
  onSelectDate,
  highlightedContestId,
  onHoverContest,
  notifScheduled,
  onScheduleNotif,
}: TimeRibbonProps) {
  const [zoom, setZoom] = useState<TimelineZoom>("7d");
  const [internalSelectedDate, setInternalSelectedDate] = useState<string | null>(null);
  const [scrubPx, setScrubPx] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(720);
  const [focusedContestId, setFocusedContestId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startScrub: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startScrub: 0,
    moved: false,
  });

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
    return Date.UTC(2026, 11, 6, 12, 0, 0);
  }, [nowMs, contests]);

  const todayKey = useMemo(
    () => getDateStringInTz(new Date(effectiveNow), tz),
    [effectiveNow, tz]
  );

  const effectiveSelectedDate = propSelectedDate ?? internalSelectedDate ?? todayKey;

  const setSelectedDate = useCallback(
    (nextKey: string) => {
      setInternalSelectedDate(nextKey);
      setScrubPx(0);
      onSelectDate?.(nextKey);
    },
    [onSelectDate]
  );

  const range = useMemo(
    () => getTimelineRange(effectiveSelectedDate, zoom, tz),
    [effectiveSelectedDate, zoom, tz]
  );

  const spanMs = Math.max(3600_000, range.endMs - range.startMs);
  const usableWidthPx = Math.max(240, viewportWidth - 16);
  const pxPerMs = usableWidthPx / spanMs;
  const isMobile = viewportWidth < 520;

  // Exclude contests > 48h from the timeline; show only contests intersecting the selected window
  const shortContestsInWindow = useMemo(
    () =>
      contests.filter(
        (c) =>
          isShortContest(c) &&
          c.endMs > range.startMs &&
          c.startMs < range.endMs
      ),
    [contests, range.startMs, range.endMs]
  );

  // Also exclude >48h contests completely for lane presence across upcoming feed so lanes stay honest
  const allShortContests = useMemo(
    () => contests.filter((c) => isShortContest(c)),
    [contests]
  );

  const lanes = useMemo(() => {
    const sourceForLanes =
      shortContestsInWindow.length > 0 ? shortContestsInWindow : allShortContests;
    const present = new Set(sourceForLanes.map((c) => c.platform));
    const ordered = [
      ...ALL_PLATFORMS.filter((p) => present.has(p)),
      ...Array.from(present).filter((p) => !(ALL_PLATFORMS as readonly string[]).includes(p)),
    ];
    return ordered.length > 0 ? ordered : ["Codeforces", "CodeChef", "LeetCode", "AtCoder"];
  }, [shortContestsInWindow, allShortContests]);

  const clashMap = useMemo(() => {
    const map = new Map<string, Contest[]>();
    for (const c of shortContestsInWindow) {
      const clashes = findClashingContests(c, shortContestsInWindow);
      if (clashes.length > 0) map.set(c.id, clashes);
    }
    return map;
  }, [shortContestsInWindow]);

  // NOW marker visibility rule:
  // - 24h view: only when selectedDate is today
  // - 7d / 30d view: when current time falls inside the displayed range
  const showNowMarker = useMemo(() => {
    if (nowMs === null) return false;
    if (zoom === "24h" && effectiveSelectedDate !== todayKey) return false;
    return nowMs >= range.startMs && nowMs <= range.endMs;
  }, [nowMs, zoom, effectiveSelectedDate, todayKey, range.startMs, range.endMs]);

  const nowX = showNowMarker && nowMs !== null ? 8 + (nowMs - range.startMs) * pxPerMs : -999;

  // Compute ticks inside [range.startMs, range.endMs] avoiding collisions with NOW badge
  const ticks = useMemo(() => {
    const list: { x: number; label: string }[] = [];

    if (zoom === "24h") {
      const stepH = isMobile ? 6 : 4;
      for (let h = 0; h < 24; h += stepH) {
        const t = range.startMs + h * 3600_000;
        if (t >= range.endMs) break;
        const x = 8 + (t - range.startMs) * pxPerMs;
        if (showNowMarker && Math.abs(x - nowX) < 42) continue;
        list.push({
          x,
          label: `${String(h).padStart(2, "0")}:00`,
        });
      }
      return list;
    }

    const stepDays = zoom === "7d" ? (isMobile ? 2 : 1) : isMobile ? 7 : 5;
    const maxDays = zoom === "7d" ? 7 : 30;
    for (let d = 0; d < maxDays; d += stepDays) {
      const dk = addDaysToDateKey(range.startDateKey, d);
      const t = tzLocalMidnightToUtcMs(dk, tz);
      if (t >= range.endMs) break;
      const x = 8 + (t - range.startMs) * pxPerMs;
      if (x > viewportWidth - 48) continue;
      if (showNowMarker && Math.abs(x - nowX) < 44) continue;
      const raw = formatDateOnly(t, tz);
      list.push({
        x,
        label: isMobile ? raw.replace(/^[A-Za-z]+,\s*/, "") : raw,
      });
    }
    return list;
  }, [
    zoom,
    isMobile,
    range.startMs,
    range.endMs,
    range.startDateKey,
    pxPerMs,
    tz,
    viewportWidth,
    showNowMarker,
    nowX,
  ]);

  // Pack overlapping pills into non-overlapping sub-rows inside each platform lane
  const packedLanes = useMemo(() => {
    let cumulativeTop = 26;
    return lanes.map((platform) => {
      const laneContests = shortContestsInWindow.filter((c) => c.platform === platform);
      const rawItems = laneContests.map((contest) => {
        const clampedStart = Math.max(range.startMs, contest.startMs);
        const clampedEnd = Math.min(range.endMs, contest.endMs);
        const rawLeft = 8 + (clampedStart - range.startMs) * pxPerMs;
        const spanWidth = (clampedEnd - clampedStart) * pxPerMs;
        const maxAvail = Math.max(84, viewportWidth - rawLeft - 6);
        const widthPx = Math.min(maxAvail, Math.max(88, spanWidth));
        return { contest, leftPx: rawLeft, widthPx };
      });
      const { placed, rowCount } = packLaneSubRows(rawItems);
      const heightPx = Math.max(36, rowCount * 32 + 6);
      const topY = cumulativeTop;
      cumulativeTop += heightPx;
      return {
        platform,
        color: PLATFORM_COLORS[platform] ?? "#7C5CFF",
        placed,
        heightPx,
        topY,
      };
    });
  }, [lanes, shortContestsInWindow, range.startMs, range.endMs, pxPerMs, viewportWidth]);

  const totalWorldHeight = useMemo(() => {
    if (packedLanes.length === 0) return 96;
    const last = packedLanes[packedLanes.length - 1];
    return Math.max(96, last.topY + last.heightPx);
  }, [packedLanes]);

  const stepZoom = useCallback(
    (dir: -1 | 1) => {
      const idx = ZOOM_ORDER.indexOf(zoom);
      const next = ZOOM_ORDER[Math.max(0, Math.min(ZOOM_ORDER.length - 1, idx + dir))];
      if (next !== zoom) {
        setZoom(next);
        setScrubPx(0);
      }
    },
    [zoom]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startScrub: scrubPx,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 4) dragRef.current.moved = true;
    const clamped = Math.max(-140, Math.min(140, dragRef.current.startScrub - dx));
    setScrubPx(clamped);
  };

  const endDrag = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setScrubPx(0);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      setFocusedContestId(null);
      return;
    }
    if (e.target instanceof HTMLAnchorElement) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setSelectedDate(stepSelectedDate(effectiveSelectedDate, zoom, 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSelectedDate(stepSelectedDate(effectiveSelectedDate, zoom, -1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSelectedDate(todayKey);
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
    return shortContestsInWindow.find((c) => c.id === id) ?? null;
  }, [focusedContestId, highlightedContestId, shortContestsInWindow]);

  const activePillClashes = activePillContest
    ? clashMap.get(activePillContest.id) ?? []
    : [];

  const rangeDateSummary =
    zoom === "24h"
      ? formatDateOnly(range.startMs, tz)
      : `${formatDateOnly(range.startMs, tz)} – ${formatDateOnly(range.endMs - 60_000, tz)}`;

  return (
    <section
      className="time-ribbon h-full flex flex-col justify-between"
      aria-label="Contest Timeline"
      onKeyDown={onKeyDown}
    >
      <div>
        {/* Controls header */}
        <div className="ribbon-header">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <span className="ribbon-title">Contest Timeline</span>
            <span className="ribbon-sub">
              {shortContestsInWindow.length} contest
              {shortContestsInWindow.length === 1 ? "" : "s"} in this range
            </span>
            <span
              className="text-[11px] font-mono hidden sm:inline"
              style={{ color: "var(--accent-text)" }}
            >
              {rangeDateSummary}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDate(todayKey)}
              className={`chip !min-h-[28px] !px-2.5 text-[11px] font-mono ${
                effectiveSelectedDate === todayKey ? "active" : ""
              }`}
              aria-label="Jump timeline to Today"
            >
              <Calendar size={11} aria-hidden="true" />
              <span>Today</span>
            </button>

            <button
              type="button"
              className="btn-icon !w-[28px] !h-[28px]"
              onClick={() => setSelectedDate(stepSelectedDate(effectiveSelectedDate, zoom, -1))}
              aria-label="Previous timeline period"
              title="Previous period"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              className="btn-icon !w-[28px] !h-[28px]"
              onClick={() => setSelectedDate(stepSelectedDate(effectiveSelectedDate, zoom, 1))}
              aria-label="Next timeline period"
              title="Next period"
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
                  onClick={() => {
                    setZoom(z);
                    setScrubPx(0);
                  }}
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

        {/* Capped-height body: permanent sticky left rail + date-window viewport */}
        <div className="ribbon-body-grid">
          <div className="ribbon-left-rail" aria-hidden="true">
            <div className="ribbon-rail-header">Platform</div>
            {packedLanes.map((lane) => (
              <div
                key={lane.platform}
                className="ribbon-rail-cell"
                style={{ height: lane.heightPx }}
              >
                <PlatformLogo platform={lane.platform} size={28} />
                <span className="ribbon-rail-name">{lane.platform}</span>
              </div>
            ))}
          </div>

          <div
            ref={viewportRef}
            tabIndex={0}
            role="region"
            aria-label={`Timeline axis for ${rangeDateSummary} at ${zoom} zoom. Use Left and Right arrow keys to change date, Home for Today.`}
            className="ribbon-viewport"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {showNowMarker && (
              <div
                className="ribbon-playhead"
                style={{ left: nowX }}
                aria-hidden="true"
              >
                <span className="ribbon-playhead-badge">NOW</span>
              </div>
            )}

            <div
              className="ribbon-world"
              style={{
                transform: scrubPx ? `translate3d(${-scrubPx}px, 0, 0)` : undefined,
                height: totalWorldHeight,
              }}
            >
              {/* Time axis ticks */}
              <div className="ribbon-axis" aria-hidden="true">
                {ticks.map((tick, idx) => (
                  <div
                    key={`${tick.label}-${idx}`}
                    className="ribbon-tick"
                    style={{ left: tick.x }}
                  >
                    <span className="ribbon-tick-label">{tick.label}</span>
                  </div>
                ))}
              </div>

              {/* Stacked platform lanes + non-overlapping pills */}
              {packedLanes.map((lane) => (
                <div
                  key={lane.platform}
                  className="ribbon-lane"
                  style={{
                    top: lane.topY,
                    height: lane.heightPx,
                    ["--lane-color" as string]: lane.color,
                  }}
                >
                  {lane.placed.map(({ contest, leftPx, widthPx, subRow }) => {
                    const slug = contestToSlug(contest);
                    const clashes = clashMap.get(contest.id) ?? [];
                    const hasClash = clashes.length > 0;
                    const isHighlighted = highlightedContestId === contest.id;
                    const isFocused = focusedContestId === contest.id;
                    const timeDesc = formatDisplayTime(contest.startMs, tz);
                    const durDesc = formatDuration(contest.durationSec);
                    const clashDesc = hasClash
                      ? ` · overlaps ${clashes.map((x) => x.name).join(", ")}`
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
                        className={`ribbon-pill ${isHighlighted || isFocused ? "is-active" : ""}`}
                        data-contest-id={contest.id}
                        title={`${contest.name} · ${formatTimeOnly(contest.startMs, tz)} · ${durDesc}${clashDesc}`}
                        style={{
                          left: leftPx,
                          top: 4 + subRow * 32,
                          width: widthPx,
                          borderColor:
                            isHighlighted || isFocused ? lane.color : undefined,
                        }}
                        aria-label={`${contest.platform} ${contest.name}, ${timeDesc}, duration ${durDesc}${clashDesc}`}
                      >
                        <span
                          className="ribbon-pill-dot"
                          style={{ background: lane.color }}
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
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Focused / Hovered pill detail bar */}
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
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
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
