"use client";

import { useEffect, useRef, useState } from "react";
import { m, LayoutGroup } from "motion/react";
import { Contest, ContestSection } from "@/app/types";
import { SPRINGS } from "@/lib/motion";
import { TimetableRow, MobileCard } from "./ContestCard";

const SECTION_META: Record<
  ContestSection,
  { label: string; emptyText: string }
> = {
  live: { label: "Live Now", emptyText: "Nothing live right now. Grind some problems." },
  today: { label: "Today", emptyText: "Clear calendar today — go warm up on old problems." },
  tomorrow: { label: "Tomorrow", emptyText: "Nothing tomorrow. Still, check back." },
  "this-week": { label: "This Week", emptyText: "Quiet week ahead. Perfect for upsolving." },
  later: { label: "Later", emptyText: "Nothing scheduled further out yet." },
  "long-running": {
    label: "Long-running",
    emptyText: "No long-running contests active or scheduled.",
  },
};

interface ContestSectionProps {
  section: ContestSection;
  contests: Contest[];
  tz: string;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
  favoritesSet?: Set<string>;
  onToggleFavorite?: (c: Contest) => void;
  mutedSet?: Set<string>;
  onToggleMute?: (c: Contest) => void;
  highlightedContestId?: string | null;
  onHoverContest?: (id: string | null) => void;
  onContestMode: (c: Contest) => void;
}

export default function ContestSectionComponent({
  section,
  contests,
  tz,
  notifScheduled,
  onScheduleNotif,
  favoritesSet,
  onToggleFavorite,
  mutedSet,
  onToggleMute,
  highlightedContestId,
  onHoverContest,
  onContestMode,
}: ContestSectionProps) {
  const meta = SECTION_META[section];
  const sectionRef = useRef<HTMLElement>(null);
  const [hasEntered, setHasEntered] = useState(false);

  // One-shot masked section reveal (never replays once triggered)
  useEffect(() => {
    if (hasEntered) return;
    const el = sectionRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setHasEntered(true), 0);
      return () => clearTimeout(t);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.04 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasEntered]);

  return (
    <section
      ref={sectionRef}
      id={`section-${section}`}
      aria-labelledby={`section-label-${section}`}
      className={hasEntered ? "section-entered" : ""}
    >
      {/* Section header with masked editorial text rise */}
      <div className="section-header section-reveal-mask">
        {section === "live" && <span className="live-dot mr-1" aria-hidden="true" />}
        <h2 id={`section-label-${section}`} className="section-label">
          {meta.label}
        </h2>
        {contests.length > 0 && (
          <span className="section-count" title={`${contests.length} contests`}>
            {contests.length}
          </span>
        )}
        {section === "live" && contests.length > 0 && (
          <span
            className="ml-auto mono-sm"
            style={{
              color: "var(--live-text)",
              fontFamily: "var(--font-mono)",
              fontSize: "0.7rem",
            }}
            role="status"
          >
            Go go go!
          </span>
        )}
      </div>

      <div className="amber-rule" />

      {/* Timetable header — desktop only */}
      {contests.length > 0 && (
        <div
          className="timetable-header timetable-view"
          style={{
            display: undefined,
            gridTemplateColumns: "3fr 2fr 2fr 1fr auto",
            padding: "8px 0",
            fontSize: "0.6875rem",
            fontFamily: "var(--font-mono)",
            color: "var(--text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          <span>Contest</span>
          <span style={{ padding: "0 16px" }}>Start</span>
          <span style={{ padding: "0 16px" }}>Countdown</span>
          <span style={{ padding: "0 16px" }}>Duration</span>
          <span style={{ padding: "0 4px" }}>Actions</span>
        </div>
      )}

      {contests.length === 0 ? (
        <div className="empty-state">{meta.emptyText}</div>
      ) : (
        <LayoutGroup id={`section-group-${section}`}>
          {/* Desktop rows with smooth layout transitions when filters reorder items */}
          <div className="timetable-view" role="table" aria-label={`${meta.label} contests`}>
            {contests.map((c) => (
              <m.div key={c.id} layout="position" transition={SPRINGS.snappy}>
                <TimetableRow
                  contest={c}
                  tz={tz}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={onScheduleNotif}
                  isFavorite={favoritesSet?.has(c.id) ?? false}
                  onToggleFavorite={onToggleFavorite}
                  isMuted={mutedSet?.has(c.id) ?? false}
                  onToggleMute={onToggleMute}
                  highlightedContestId={highlightedContestId}
                  onHoverContest={onHoverContest}
                  onContestMode={onContestMode}
                />
              </m.div>
            ))}
          </div>

          {/* Mobile cards */}
          <div className="mobile-view space-y-2.5 pt-2">
            {contests.map((c) => (
              <m.div key={c.id} layout="position" transition={SPRINGS.snappy}>
                <MobileCard
                  contest={c}
                  tz={tz}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={onScheduleNotif}
                  isFavorite={favoritesSet?.has(c.id) ?? false}
                  onToggleFavorite={onToggleFavorite}
                  isMuted={mutedSet?.has(c.id) ?? false}
                  onToggleMute={onToggleMute}
                  highlightedContestId={highlightedContestId}
                  onHoverContest={onHoverContest}
                  onContestMode={onContestMode}
                />
              </m.div>
            ))}
          </div>
        </LayoutGroup>
      )}
    </section>
  );
}
