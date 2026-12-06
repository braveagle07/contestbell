"use client";

import { useEffect, useRef } from "react";
import { Contest, ContestSection } from "@/app/types";
import { TimetableRow, MobileCard } from "./ContestCard";

const SECTION_META: Record<
  ContestSection,
  { label: string; emptyText: string }
> = {
  live:       { label: "Live Now",  emptyText: "Nothing live right now. Grind some problems." },
  today:      { label: "Today",     emptyText: "Clear calendar today — go warm up on old problems." },
  tomorrow:   { label: "Tomorrow",  emptyText: "Nothing tomorrow. Still, check back." },
  "this-week":    { label: "This Week",    emptyText: "Quiet week ahead. Perfect for upsolving." },
  later:          { label: "Later",        emptyText: "Nothing scheduled further out yet." },
  "long-running": { label: "Long-running", emptyText: "No long-running contests active or scheduled." },
};

interface ContestSectionProps {
  section: ContestSection;
  contests: Contest[];
  tz: string;
  notifScheduled: Set<string>;
  onScheduleNotif: (c: Contest) => void;
  goingSet: Set<string>;
  attendedSet: Set<string>;
  onToggleGoing: (c: Contest) => void;
  onMarkAttended: (c: Contest) => void;
  onContestMode: (c: Contest) => void;
}

export default function ContestSectionComponent({
  section, contests, tz, notifScheduled, onScheduleNotif,
  goingSet, attendedSet, onToggleGoing, onMarkAttended, onContestMode,
}: ContestSectionProps) {
  const meta = SECTION_META[section];
  const sectionRef = useRef<HTMLElement>(null);

  // Scroll-reveal with IntersectionObserver + stagger
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    const children = Array.from(el.querySelectorAll(".reveal"));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            const idx = children.indexOf(target);
            target.style.transitionDelay = `${idx * 40}ms`;
            target.classList.add("visible");
            observer.unobserve(target);
          }
        });
      },
      { threshold: 0.05 }
    );
    children.forEach((c) => observer.observe(c));
    return () => observer.disconnect();
  }, [contests]);

  return (
    <section
      ref={sectionRef}
      id={`section-${section}`}
      aria-labelledby={`section-label-${section}`}
    >
      {/* Section header */}
      <div className="section-header reveal">
        {section === "live" && (
          <span className="live-dot mr-1" aria-hidden="true" />
        )}
        <h2
          id={`section-label-${section}`}
          className="section-label"
        >
          {meta.label}
        </h2>
        {contests.length > 0 && (
          <span className="section-count" aria-label={`${contests.length} contests`}>
            {contests.length}
          </span>
        )}
        {section === "live" && contests.length > 0 && (
          <span
            className="ml-auto mono-sm"
            style={{ color: "var(--live-text)", fontFamily: "var(--font-mono)", fontSize: "0.7rem" }}
            role="status"
          >
            Go go go!
          </span>
        )}
      </div>

      <div className="amber-rule reveal" />

      {/* Timetable header — desktop only */}
      {contests.length > 0 && (
        <div className="timetable-header timetable-view reveal" aria-hidden="true">
          <div className="th-cell">Contest</div>
          <div className="th-cell">Start</div>
          <div className="th-cell">Countdown</div>
          <div className="th-cell">Duration</div>
          <div className="th-cell" style={{ textAlign: "right" }}>Actions</div>
        </div>
      )}

      {/* Contest list */}
      {contests.length === 0 ? (
        <p
          className="reveal mono-sm py-6"
          style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          {meta.emptyText}
        </p>
      ) : (
        <>
          {/* Desktop timetable */}
          <div
            className="timetable-view"
            role="table"
            aria-label={`${meta.label} contests`}
          >
            {contests.map((c) => (
              <div key={c.id} className="reveal" role="rowgroup">
                <TimetableRow
                  contest={c}
                  tz={tz}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={onScheduleNotif}
                  going={goingSet.has(c.id)}
                  attended={attendedSet.has(c.id)}
                  onToggleGoing={onToggleGoing}
                  onMarkAttended={onMarkAttended}
                  onContestMode={onContestMode}
                />
              </div>
            ))}
          </div>

          {/* Mobile cards */}
          <div className="mobile-view space-y-3 pt-3">
            {contests.map((c) => (
              <div key={c.id} className="reveal">
                <MobileCard
                  contest={c}
                  tz={tz}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={onScheduleNotif}
                  going={goingSet.has(c.id)}
                  attended={attendedSet.has(c.id)}
                  onToggleGoing={onToggleGoing}
                  onMarkAttended={onMarkAttended}
                  onContestMode={onContestMode}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
