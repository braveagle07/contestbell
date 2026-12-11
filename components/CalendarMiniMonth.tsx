"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Contest } from "@/app/types";
import { contestToSlug } from "@/lib/contest-slug";
import { PLATFORM_COLORS, parseDateKey } from "@/lib/timeline";
import { formatDateOnly, formatTimeOnly, getDateStringInTz } from "@/lib/utils";

interface CalendarMiniMonthProps {
  contests: Contest[];
  tz: string;
  nowMs: number | null;
  selectedDate?: string;
  onSelectDate?: (dateKey: string) => void;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export default function CalendarMiniMonth({
  contests,
  tz,
  nowMs,
  selectedDate,
  onSelectDate,
}: CalendarMiniMonthProps) {
  const todayKey = useMemo(() => {
    if (nowMs !== null) return getDateStringInTz(new Date(nowMs), tz);
    if (contests[0]) return getDateStringInTz(new Date(contests[0].startMs), tz);
    return "2026-12-06";
  }, [nowMs, tz, contests]);

  const [internalDate, setInternalDate] = useState<string | null>(null);
  const activeDayKey = selectedDate ?? internalDate ?? todayKey;

  const parsedActive = parseDateKey(activeDayKey);
  const [monthCursor, setMonthCursor] = useState<{
    anchorKey: string;
    offset: number;
  }>({ anchorKey: activeDayKey, offset: 0 });

  const effectiveMonthOffset =
    monthCursor.anchorKey === activeDayKey ? monthCursor.offset : 0;

  const viewDate = useMemo(
    () =>
      new Date(
        Date.UTC(parsedActive.year, parsedActive.month - 1 + effectiveMonthOffset, 1)
      ),
    [parsedActive.year, parsedActive.month, effectiveMonthOffset]
  );

  const year = viewDate.getUTCFullYear();
  const month = viewDate.getUTCMonth();
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(viewDate);

  const contestsByDate = useMemo(() => {
    const map = new Map<string, Contest[]>();
    for (const c of contests) {
      const key = getDateStringInTz(new Date(c.startMs), tz);
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    return map;
  }, [contests, tz]);

  const cells = useMemo(() => {
    const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const list: ({ day: number; key: string } | null)[] = [];
    for (let i = 0; i < firstDow; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      list.push({ day: d, key });
    }
    return list;
  }, [year, month]);

  const dayContests = contestsByDate.get(activeDayKey) ?? [];

  const handleSelectDate = (key: string) => {
    setInternalDate(key);
    setMonthCursor({ anchorKey: key, offset: 0 });
    onSelectDate?.(key);
  };

  return (
    <section
      className="detail-stat-card h-full flex flex-col justify-between"
      aria-label="Calendar mini-month"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <span className="detail-stat-label !mb-0">Your Calendar</span>
            <h3
              className="text-sm font-semibold"
              style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
            >
              {monthLabel}
            </h3>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn-icon !w-7 !h-7"
              onClick={() =>
                setMonthCursor((prev) => ({
                  anchorKey: activeDayKey,
                  offset: (prev.anchorKey === activeDayKey ? prev.offset : 0) - 1,
                }))
              }
              aria-label="Previous month"
            >
              <ChevronLeft size={12} />
            </button>
            <button
              type="button"
              className="btn-icon !w-7 !h-7"
              onClick={() =>
                setMonthCursor((prev) => ({
                  anchorKey: activeDayKey,
                  offset: (prev.anchorKey === activeDayKey ? prev.offset : 0) + 1,
                }))
              }
              aria-label="Next month"
            >
              <ChevronRight size={12} />
            </button>
            <Link
              href="/calendar"
              prefetch={false}
              className="text-[11px] font-mono ml-1 hover:underline"
              style={{ color: "var(--accent-text)" }}
            >
              View &rarr;
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center mb-2" aria-hidden="true">
          {WEEKDAYS.map((w) => (
            <span
              key={w}
              className="text-[10px] font-mono py-0.5"
              style={{ color: "var(--text-muted)" }}
            >
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1" role="group" aria-label={monthLabel}>
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} />;
            const items = contestsByDate.get(cell.key) ?? [];
            const count = items.length;
            const isToday = cell.key === todayKey;
            const isSelected = cell.key === activeDayKey;

            // Distinct platform colors for dots when multiple platforms share a day
            const distinctPlatforms = Array.from(new Set(items.map((c) => c.platform))).slice(0, 3);

            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => handleSelectDate(cell.key)}
                aria-pressed={isSelected}
                aria-label={`${cell.day} (${cell.key}), ${count} contest${count === 1 ? "" : "s"}`}
                className="relative flex flex-col items-center justify-center rounded text-xs font-mono py-1.5 transition-colors"
                style={{
                  background: isSelected
                    ? "var(--accent-primary)"
                    : isToday
                    ? "var(--accent-glow)"
                    : "transparent",
                  color: isSelected
                    ? "var(--accent-ink)"
                    : count > 0
                    ? "var(--text-primary)"
                    : "var(--text-muted)",
                  border:
                    isToday && !isSelected
                      ? "1px solid var(--border-accent)"
                      : "1px solid transparent",
                  fontWeight: count > 0 || isToday ? 700 : 400,
                }}
              >
                <span>{cell.day}</span>
                {distinctPlatforms.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 mt-0.5" aria-hidden="true">
                    {distinctPlatforms.map((platform) => (
                      <span
                        key={platform}
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          background: isSelected
                            ? "var(--accent-ink)"
                            : PLATFORM_COLORS[platform] ?? "var(--brand-amber)",
                        }}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contests on the selected date */}
      <div
        className="mt-4 pt-3 space-y-2"
        style={{ borderTop: "1px solid var(--border)" }}
        aria-label={`Contests on ${activeDayKey}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            {activeDayKey === todayKey
              ? "Today"
              : dayContests[0]
              ? formatDateOnly(dayContests[0].startMs, tz)
              : activeDayKey}
          </span>
          <span className="text-[10px] font-mono" style={{ color: "var(--text-muted)" }}>
            {dayContests.length} round{dayContests.length === 1 ? "" : "s"}
          </span>
        </div>

        {dayContests.length === 0 ? (
          <p className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
            No contests on {activeDayKey}.
          </p>
        ) : (
          <div className="space-y-1.5">
            {dayContests.slice(0, 4).map((c) => (
              <Link
                key={c.id}
                href={`/contests/${contestToSlug(c)}`}
                className="flex items-center justify-between gap-2 text-[11px] hover:underline"
                style={{ color: "var(--text-secondary)" }}
                title={`${c.name} (${formatTimeOnly(c.startMs, tz)})`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ background: PLATFORM_COLORS[c.platform] ?? "var(--brand-amber)" }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium">{c.name}</span>
                </span>
                <span className="font-mono flex-shrink-0" style={{ color: "var(--accent-text)" }}>
                  {formatTimeOnly(c.startMs, tz)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
