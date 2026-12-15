"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { m, AnimatePresence } from "motion/react";
import { Bell, BellOff, Check, LogIn, SlidersHorizontal } from "lucide-react";
import type { Contest } from "@/app/types";
import { useAuth } from "@/lib/supabase/auth-context";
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
  const auth = useAuth();
  const pathname = usePathname() || "/";
  const isSignedIn = Boolean(auth.user);
  const [expanded, setExpanded] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const signInWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!signInOpen) return;
    const onDown = (e: MouseEvent) => {
      if (signInWrapRef.current && !signInWrapRef.current.contains(e.target as Node)) {
        setSignInOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSignInOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [signInOpen]);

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

  // Signed-out users see a friendly sign-in prompt instead of requesting permission or scheduling alerts
  if (!isSignedIn) {
    return (
      <div
        ref={signInWrapRef}
        className={`relative inline-flex ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {variant === "icon" ? (
          <button
            type="button"
            className="btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              setSignInOpen((v) => !v);
            }}
            aria-expanded={signInOpen}
            aria-haspopup="dialog"
            aria-label={`Remind me for ${contest.name}`}
            title="Sign in with Google to get reminders"
          >
            <BellOff size={13} />
          </button>
        ) : (
          <button
            type="button"
            className="btn-ghost"
            onClick={(e) => {
              e.stopPropagation();
              setSignInOpen((v) => !v);
            }}
            aria-expanded={signInOpen}
            aria-haspopup="dialog"
            aria-label={`Remind me for ${contest.name}`}
            title="Sign in with Google to get reminders"
          >
            <BellOff size={13} aria-hidden="true" />
            <span>Remind me</span>
          </button>
        )}

        {signInOpen && (
          <div
            role="dialog"
            aria-label={`Sign in required for ${contest.name} reminders`}
            className="row-overflow-menu !w-64 max-w-[calc(100vw-32px)] !p-3 space-y-2.5 z-50"
            style={variant === "icon" ? { right: 0 } : { left: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Sign in with Google to get reminders
            </p>
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Calendar and .ics exports work without signing in.
            </p>
            <button
              type="button"
              className="btn-primary !text-xs w-full justify-center"
              onClick={() => {
                setSignInOpen(false);
                void auth.signInWithGoogle(pathname);
              }}
            >
              <LogIn size={12} aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          </div>
        )}
      </div>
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
