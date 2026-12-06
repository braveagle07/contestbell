"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, ExternalLink } from "lucide-react";
import { contestToSlug, findClashingContests } from "@/lib/contest-slug";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { downloadICS, formatDisplayTime, formatDuration, getDateStringInTz } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import PlatformLogo from "@/components/PlatformLogo";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarPage() {
  const {
    data,
    isValidating,
    mutate,
    nowMs,
    mounted,
    activeContests,
    availablePlatforms,
  } = useContestData();
  const { timezone } = useClientPrefs();

  const refMs = nowMs ?? data?.serverTime ?? 1_796_559_600_000;
  const refDate = new Date(refMs);
  const refYear = refDate.getUTCFullYear();
  const refMonth = refDate.getUTCMonth();

  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const viewDate = useMemo(
    () => new Date(Date.UTC(refYear, refMonth + monthOffset, 1)),
    [refYear, refMonth, monthOffset]
  );

  const year = viewDate.getUTCFullYear();
  const month = viewDate.getUTCMonth();
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(viewDate);

  const todayKey = nowMs !== null ? getDateStringInTz(new Date(nowMs), timezone) : "";

  const contestsByDate = useMemo(() => {
    const map = new Map<string, typeof activeContests>();
    for (const c of activeContests) {
      const key = getDateStringInTz(new Date(c.startMs), timezone);
      const list = map.get(key) ?? [];
      list.push(c);
      map.set(key, list);
    }
    return map;
  }, [activeContests, timezone]);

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

  const activeDayKey = selectedDayKey ?? todayKey;
  const dayContests = contestsByDate.get(activeDayKey) ?? [];

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="h1 mb-1">Calendar</h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            Inspect scheduled rounds by day, spot overlapping contests, and export `.ics` files.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setMonthOffset((m) => m - 1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-heading text-sm font-semibold min-w-[140px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setMonthOffset((m) => m + 1)}
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Month Grid */}
        <section
          className="lg:col-span-2 detail-stat-card"
          aria-label={monthLabel}
        >
          <div className="grid grid-cols-7 gap-1.5 mb-2 text-center">
            {WEEKDAYS.map((w) => (
              <span
                key={w}
                className="text-[11px] font-mono uppercase py-1"
                style={{ color: "var(--text-muted)" }}
              >
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="min-h-[68px]" />;
              const items = contestsByDate.get(cell.key) ?? [];
              const isToday = cell.key === todayKey;
              const isSelected = cell.key === activeDayKey;

              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedDayKey(cell.key)}
                  aria-pressed={isSelected}
                  className="min-h-[68px] p-1.5 rounded-md border text-left flex flex-col justify-between transition-colors"
                  style={{
                    background: isSelected
                      ? "var(--accent-glow)"
                      : "var(--bg-overlay)",
                    borderColor: isSelected
                      ? "var(--accent-primary)"
                      : isToday
                      ? "var(--border-amber)"
                      : "var(--border)",
                  }}
                >
                  <span
                    className="text-xs font-mono font-semibold"
                    style={{
                      color: isSelected
                        ? "var(--accent-text)"
                        : isToday
                        ? "var(--text-amber)"
                        : "var(--text-secondary)",
                    }}
                  >
                    {cell.day}
                  </span>
                  {items.length > 0 && (
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded truncate w-full"
                      style={{
                        background: "var(--bg-raised)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      {items.length} round{items.length > 1 ? "s" : ""}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Day Agenda */}
        <section className="detail-stat-card" aria-label={`Contests on ${activeDayKey}`}>
          <span className="detail-stat-label">Agenda · {activeDayKey || "Select a date"}</span>

          {dayContests.length === 0 ? (
            <p className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
              No contests scheduled on this date.
            </p>
          ) : (
            <div className="space-y-3 mt-2">
              {dayContests.map((c) => {
                const clashes = findClashingContests(c, activeContests);
                return (
                  <div
                    key={c.id}
                    className="p-3 rounded-md border"
                    style={{
                      background: "var(--bg-overlay)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <PlatformLogo platform={c.platform} size={28} />
                      <span className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                        {c.platform}
                      </span>
                      {c.confidence === "estimated" && <span className="badge-estimated">EST.</span>}
                      {clashes.length > 0 && (
                        <span
                          className="ml-auto inline-flex items-center gap-1 text-[10px] font-mono"
                          style={{ color: "var(--text-amber)" }}
                          title={`Overlaps with ${clashes.map((x) => x.name).join(", ")}`}
                        >
                          <AlertTriangle size={11} aria-hidden="true" />
                          Clash
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/contests/${contestToSlug(c)}`}
                      className="block text-sm font-semibold hover:underline mb-1"
                      style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                    >
                      {c.name}
                    </Link>

                    <p className="text-[11px] font-mono mb-3" style={{ color: "var(--text-muted)" }}>
                      {formatDisplayTime(c.startMs, timezone)} &middot; {formatDuration(c.durationSec)}
                    </p>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="btn-ghost !text-xs !py-1"
                        onClick={() => downloadICS(c)}
                      >
                        <Download size={12} aria-hidden="true" />
                        <span>.ics</span>
                      </button>
                      {c.url ? (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-ghost !text-xs !py-1"
                        >
                          <ExternalLink size={12} aria-hidden="true" />
                          <span>Open</span>
                        </a>
                      ) : (
                        <span className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                          Link unavailable
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
