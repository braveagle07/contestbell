"use client";

import { useState, useSyncExternalStore } from "react";
import { m, AnimatePresence } from "motion/react";
import { Bell, BellOff, Check, SlidersHorizontal } from "lucide-react";
import type { Contest } from "@/app/types";
import {
  FEATURE_MULTI_REMINDERS,
  PREFS_CHANGE_EVENT,
  REMINDER_CHIP_OFFSETS,
  REMINDER_OFFSET_SHORT,
  type ReminderLeadOffset,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";
import { SPRINGS } from "@/lib/motion";

interface ReminderControlProps {
  contest: Contest;
  isScheduled: boolean;
  onScheduleNotif: (c: Contest) => void;
  activeOffsets?: ReminderLeadOffset[];
  onToggleOffset?: (c: Contest, offset: ReminderLeadOffset) => void;
  variant?: "icon" | "button";
  className?: string;
}

function subscribeOffsets(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PREFS_CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export default function ReminderControl({
  contest,
  isScheduled,
  onScheduleNotif,
  activeOffsets: propOffsets,
  onToggleOffset,
  variant = "button",
  className = "",
}: ReminderControlProps) {
  const [expanded, setExpanded] = useState(false);

  const offsetsJson = useSyncExternalStore(
    subscribeOffsets,
    () => JSON.stringify(localPrefs.getReminderOffsets(contest.id)),
    () => "[]"
  );
  const localOffsets: ReminderLeadOffset[] = JSON.parse(offsetsJson);
  const activeOffsets = propOffsets ?? localOffsets;

  // EST. contests never trigger notifications
  if (!canNotifyContest(contest)) {
    if (variant === "icon") {
      return (
        <button
          type="button"
          className={`btn-icon opacity-50 cursor-not-allowed ${className}`}
          disabled
          aria-label={`Notifications disabled for estimated contest ${contest.name}`}
          title="Estimated contest — notifications off until confirmed"
        >
          <BellOff size={13} />
        </button>
      );
    }
    return (
      <button
        type="button"
        className={`btn-ghost opacity-60 cursor-not-allowed ${className}`}
        disabled
        aria-label={`Notifications disabled for estimated contest ${contest.name}`}
        title="Estimated contest — notifications off until confirmed"
      >
        <BellOff size={13} aria-hidden="true" />
        <span>EST. no alerts</span>
      </button>
    );
  }

  // Compact table / card icon keeps 1-click toggle + clean "Remind me" aria-label
  if (variant === "icon" || !FEATURE_MULTI_REMINDERS) {
    if (variant === "icon") {
      return (
        <button
          type="button"
          className={`btn-icon ${className}`}
          onClick={(e) => {
            e.stopPropagation();
            onScheduleNotif(contest);
          }}
          aria-label={
            isScheduled
              ? `Reminder scheduled for ${contest.name}`
              : `Remind me for ${contest.name}`
          }
          title={
            isScheduled
              ? `Reminded (${activeOffsets.map((o) => REMINDER_OFFSET_SHORT[o]).join(", ") || "on"})`
              : "Remind me (24h before, 1h before, 15m before, At start)"
          }
          style={
            isScheduled
              ? { color: "var(--accent-primary)", borderColor: "var(--border-accent)" }
              : undefined
          }
        >
          {isScheduled ? <Bell size={13} /> : <BellOff size={13} />}
        </button>
      );
    }

    return (
      <button
        type="button"
        className={`btn-ghost ${className}`}
        onClick={(e) => {
          e.stopPropagation();
          onScheduleNotif(contest);
        }}
        aria-pressed={isScheduled}
        aria-label={
          isScheduled
            ? `Reminder scheduled for ${contest.name}`
            : `Remind me for ${contest.name}`
        }
        style={
          isScheduled
            ? {
                color: "var(--accent-primary)",
                borderColor: "var(--border-accent)",
                background: "var(--accent-glow)",
              }
            : undefined
        }
      >
        {isScheduled ? <Bell size={13} aria-hidden="true" /> : <BellOff size={13} aria-hidden="true" />}
        <span>{isScheduled ? "Reminded" : "Remind me"}</span>
      </button>
    );
  }

  return (
    <m.div
      layout
      transition={SPRINGS.snappy}
      className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {!expanded ? (
          <m.div
            key="trigger-group"
            layout="position"
            className="inline-flex items-center gap-1"
          >
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onScheduleNotif(contest)}
              aria-pressed={isScheduled}
              aria-label={
                isScheduled
                  ? `Reminder scheduled for ${contest.name}`
                  : `Remind me for ${contest.name}`
              }
              style={
                isScheduled
                  ? {
                      color: "var(--accent-text)",
                      borderColor: "var(--border-accent)",
                      background: "var(--accent-glow)",
                    }
                  : undefined
              }
            >
              {isScheduled ? <Bell size={13} aria-hidden="true" /> : <BellOff size={13} aria-hidden="true" />}
              <span>
                {isScheduled && activeOffsets.length > 0
                  ? `Reminded (${activeOffsets.map((o) => REMINDER_OFFSET_SHORT[o]).join(", ")})`
                  : isScheduled
                    ? "Reminded"
                    : "Remind me"}
              </span>
            </button>
            <button
              type="button"
              className="btn-icon !w-8 !h-8"
              onClick={() => setExpanded(true)}
              aria-label={`Customize reminder offsets for ${contest.name}`}
              title="Customize remind me before options"
            >
              <SlidersHorizontal size={12} />
            </button>
          </m.div>
        ) : (
          <m.div
            key="chips"
            layout
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={SPRINGS.snappy}
            className="inline-flex items-center gap-1 p-1 rounded border flex-wrap"
            style={{
              borderColor: "var(--border-accent)",
              background: "var(--bg-raised)",
            }}
            role="group"
            aria-label="Remind me before options"
          >
            {REMINDER_CHIP_OFFSETS.map((offset) => {
              const selected = activeOffsets.includes(offset);
              return (
                <button
                  key={offset}
                  type="button"
                  onClick={() => {
                    if (onToggleOffset) {
                      onToggleOffset(contest, offset);
                    } else {
                      localPrefs.toggleReminderOffset(contest.id, offset);
                      onScheduleNotif(contest);
                    }
                  }}
                  aria-pressed={selected}
                  className={`chip !min-h-[26px] !px-2 !py-0.5 text-[11px] font-mono ${
                    selected ? "active" : ""
                  }`}
                >
                  {selected && <Check size={10} aria-hidden="true" />}
                  {REMINDER_OFFSET_SHORT[offset]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="btn-icon !w-[26px] !h-[26px]"
              aria-label="Done choosing reminder offsets"
              title="Done"
            >
              <Check size={12} />
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}
