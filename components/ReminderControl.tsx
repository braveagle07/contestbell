"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Bell, BellOff, CalendarPlus, Check, Download, LogIn, SlidersHorizontal, X } from "lucide-react";
import type { Contest } from "@/app/types";
import { useAuth } from "@/lib/supabase/auth-context";
import {
  FEATURE_MULTI_REMINDERS,
  PREFS_CHANGE_EVENT,
  REMINDER_CHIP_OFFSETS,
  REMINDER_OFFSET_LABELS,
  REMINDER_OFFSET_SHORT,
  type ReminderLeadOffset,
  canNotifyContest,
  localPrefs,
} from "@/lib/prefs";
import { downloadICS, googleCalendarUrl } from "@/lib/utils";
import PortalModalSheet from "./PortalModalSheet";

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

  // Signed-out users open a body-portal bottom sheet prompt so cards/hero never clip it
  if (!isSignedIn) {
    return (
      <div
        className={`relative inline-flex ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {variant === "icon" ? (
          <button
            type="button"
            className="btn-icon"
            onClick={(e) => {
              e.stopPropagation();
              setSignInOpen(true);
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
              setSignInOpen(true);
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

        <PortalModalSheet
          open={signInOpen}
          onClose={() => setSignInOpen(false)}
          ariaLabel={`Sign in required for ${contest.name} reminders`}
          testId="reminder-signin-sheet"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p
                  className="text-sm font-semibold"
                  style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                >
                  Sign in with Google to get reminders
                </p>
                <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                  {contest.name}
                </p>
              </div>
              <button
                type="button"
                className="btn-icon !w-8 !h-8 flex-shrink-0"
                onClick={() => setSignInOpen(false)}
                aria-label="Close sign in prompt"
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Save reminders before confirmed contests start and receive in-tab or background
              alerts. Calendar and .ics exports always work without signing in.
            </p>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                className="btn-primary !min-h-[42px] w-full justify-center"
                onClick={() => {
                  setSignInOpen(false);
                  void auth.signInWithGoogle(pathname);
                }}
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn-ghost !text-xs !min-h-[38px] justify-center"
                  onClick={() => {
                    window.open(googleCalendarUrl(contest), "_blank", "noopener");
                    setSignInOpen(false);
                  }}
                >
                  <CalendarPlus size={13} aria-hidden="true" />
                  <span>Google Calendar</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost !text-xs !min-h-[38px] justify-center"
                  onClick={() => {
                    downloadICS(contest);
                    setSignInOpen(false);
                  }}
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Download .ics</span>
                </button>
              </div>
            </div>
          </div>
        </PortalModalSheet>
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
    <div
      className={`inline-flex items-center gap-1 ${className}`}
      onClick={(e) => e.stopPropagation()}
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
        aria-expanded={expanded}
        aria-haspopup="dialog"
        aria-label={`Customize reminder offsets for ${contest.name}`}
        title="Customize remind me before options"
      >
        <SlidersHorizontal size={12} />
      </button>

      <PortalModalSheet
        open={expanded}
        onClose={() => setExpanded(false)}
        ariaLabel={`Remind me before options for ${contest.name}`}
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p
                className="text-sm font-semibold"
                style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
              >
                Remind me before
              </p>
              <p className="text-xs truncate mt-0.5" style={{ color: "var(--text-muted)" }}>
                {contest.name}
              </p>
            </div>
            <button
              type="button"
              className="btn-icon !w-8 !h-8 flex-shrink-0"
              onClick={() => setExpanded(false)}
              aria-label="Done choosing reminder offsets"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Remind me before options">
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
                  className={`chip !min-h-[38px] !px-3 text-xs font-mono ${
                    selected ? "active" : ""
                  }`}
                >
                  {selected && <Check size={12} aria-hidden="true" />}
                  <span>{REMINDER_OFFSET_LABELS[offset]}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="btn-primary w-full justify-center !min-h-[40px]"
            onClick={() => setExpanded(false)}
          >
            Done
          </button>
        </div>
      </PortalModalSheet>
    </div>
  );
}
