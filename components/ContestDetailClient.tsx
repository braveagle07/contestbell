"use client";

import {
  ViewTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Maximize2,
  Moon,
  Sun,
} from "lucide-react";
import type { ApiResponse, Contest } from "@/app/types";
import {
  contestToSlug,
  findClashingContests,
  findContestBySlug,
} from "@/lib/contest-slug";
import { calibrateServerClock, useNow } from "@/lib/now";
import { PREFS_CHANGE_EVENT, canNotifyContest, localPrefs } from "@/lib/prefs";
import { computeTension } from "@/lib/motion";
import {
  detectTimezone,
  downloadICS,
  formatDisplayTime,
  formatDuration,
  getZoneAbbr,
  googleCalendarUrl,
  normalizeTimezone,
} from "@/lib/utils";
import BrandLogo from "./BrandLogo";
import ContestMode from "./ContestMode";
import CountdownDisplay from "./CountdownDisplay";
import LivingField from "./LivingField";
import PlatformLogo from "./PlatformLogo";
import NotificationBellDropdown from "./NotificationBellDropdown";
import PracticeBeforeList from "./PracticeBeforeList";
import ReminderControl from "./ReminderControl";

const fetcher = async (url: string): Promise<ApiResponse> => {
  const requestStartLocalMs = Date.now();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const json = (await r.json()) as ApiResponse;
  calibrateServerClock({
    serverTimeMs: json.serverTime,
    dateHeader: r.headers.get("Date"),
    requestStartLocalMs,
    responseEndLocalMs: Date.now(),
  });
  return json;
};

const STORAGE_THEME = "cb-theme";
const UI_PREFS_EVENT = "cb-ui-prefs-change";

function subscribePrefs(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PREFS_CHANGE_EVENT, listener);
  window.addEventListener(UI_PREFS_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(PREFS_CHANGE_EVENT, listener);
    window.removeEventListener(UI_PREFS_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

function getThemeClient(): "dark" | "light" {
  if (typeof window === "undefined") return "dark";
  try {
    const s = localStorage.getItem(STORAGE_THEME);
    if (s === "dark" || s === "light") return s;
  } catch {}
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemeTransition(theme: "dark" | "light", x?: number, y?: number) {
  const root = document.documentElement;
  if (
    document.startViewTransition &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  ) {
    if (x !== undefined && y !== undefined) {
      root.style.setProperty("--vt-x", `${x}px`);
      root.style.setProperty("--vt-y", `${y}px`);
    }
    document.startViewTransition(() => {
      root.setAttribute("data-theme", theme);
    });
  } else {
    root.setAttribute("data-theme", theme);
  }
  try {
    localStorage.setItem(STORAGE_THEME, theme);
    window.dispatchEvent(new Event(UI_PREFS_EVENT));
  } catch {}
}

interface ContestDetailClientProps {
  slug: string;
  initialContest: Contest | null;
  initialClashes: Contest[];
}

export default function ContestDetailClient({
  slug,
  initialContest,
  initialClashes,
}: ContestDetailClientProps) {
  const nowMs = useNow();
  const [focusOpen, setFocusOpen] = useState(false);
  const [strikeSeq, setStrikeSeq] = useState(0);
  const triggeredLiveRef = useRef<Set<string>>(new Set());

  const { data, isLoading } = useSWR<ApiResponse>("/api/contests", fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });

  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const timezone = useSyncExternalStore(
    subscribePrefs,
    () => normalizeTimezone(localPrefs.getTimezone() ?? detectTimezone()),
    () => "Asia/Kolkata"
  );

  const theme = useSyncExternalStore(subscribePrefs, getThemeClient, () => "dark");

  const remindersJson = useSyncExternalStore(
    subscribePrefs,
    () => JSON.stringify(localPrefs.getReminders()),
    () => "[]"
  );
  const remindedSet = useMemo(
    () => new Set(JSON.parse(remindersJson) as string[]),
    [remindersJson]
  );

  const allContests = useMemo(() => data?.contests ?? [], [data]);
  const resolvedContest = useMemo(() => {
    if (allContests.length > 0) {
      return findContestBySlug(allContests, slug) ?? initialContest;
    }
    return initialContest;
  }, [allContests, slug, initialContest]);

  const clashes = useMemo(() => {
    if (!resolvedContest) return [];
    if (allContests.length > 0) {
      return findClashingContests(resolvedContest, allContests);
    }
    return initialClashes;
  }, [resolvedContest, allContests, initialClashes]);

  // Bell Physics strike when viewed contest transitions live
  useEffect(() => {
    if (!resolvedContest || nowMs === null) return;
    if (
      nowMs >= resolvedContest.startMs &&
      nowMs < resolvedContest.endMs &&
      !triggeredLiveRef.current.has(resolvedContest.id)
    ) {
      triggeredLiveRef.current.add(resolvedContest.id);
      const t = setTimeout(() => setStrikeSeq((s) => s + 1), 0);
      return () => clearTimeout(t);
    }
  }, [resolvedContest, nowMs]);

  const handleScheduleNotif = useCallback(
    async (contest: Contest) => {
      if (!canNotifyContest(contest)) return;
      if (typeof window === "undefined" || !("Notification" in window)) {
        localPrefs.toggleReminder(contest.id);
        return;
      }
      let perm = Notification.permission;
      if (perm === "default") perm = await Notification.requestPermission();
      if (perm !== "granted") {
        localPrefs.toggleReminder(contest.id);
        return;
      }
      const next = localPrefs.toggleReminder(contest.id);
      if (next.includes(contest.id)) {
        setStrikeSeq((s) => s + 1);
      }
    },
    []
  );

  const tension = useMemo(() => {
    if (!resolvedContest || nowMs === null) return 0;
    return computeTension([resolvedContest], nowMs, remindedSet);
  }, [resolvedContest, nowMs, remindedSet]);

  const isEnded = Boolean(
    resolvedContest && nowMs !== null && nowMs >= resolvedContest.endMs
  );
  const isLive = Boolean(
    resolvedContest &&
      nowMs !== null &&
      nowMs >= resolvedContest.startMs &&
      nowMs < resolvedContest.endMs
  );

  const userZoneAbbr = mounted ? getZoneAbbr(timezone) : "IST";

  return (
    <ViewTransition
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      default="none"
    >
      <div className="min-h-dvh flex flex-col relative">
        <LivingField tension={tension} />

        {focusOpen && resolvedContest && (
          <ContestMode
            contest={resolvedContest}
            tz={timezone}
            onClose={() => setFocusOpen(false)}
            onBellStrike={() => setStrikeSeq((s) => s + 1)}
          />
        )}

        <header className="site-header" role="banner">
          <div className="container flex items-center gap-3 safe-x" style={{ height: 56 }}>
            <Link
              href="/"
              transitionTypes={["nav-back"]}
              className="bell-logo flex-shrink-0"
              aria-label="ContestBell — back to contests"
            >
              <BrandLogo variant="header" strikeSeq={strikeSeq} />
            </Link>

            <div style={{ flex: 1 }} />

            <NotificationBellDropdown onBellStrike={() => setStrikeSeq((s) => s + 1)} />

            <button
              type="button"
              className="theme-toggle"
              onClick={(e) =>
                applyThemeTransition(theme === "dark" ? "light" : "dark", e.clientX, e.clientY)
              }
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {theme === "dark" ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <main
          className="container safe-x flex-1 relative z-10"
          style={{ paddingTop: 32, paddingBottom: 64, maxWidth: 880 }}
        >
          <Link
            href="/"
            transitionTypes={["nav-back"]}
            className="btn-ghost inline-flex items-center gap-1.5 mb-6"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to contests</span>
          </Link>

          {!resolvedContest && isLoading && (
            <div className="hero-card" style={{ minHeight: 240 }} aria-hidden="true">
              <div className="skeleton" style={{ width: 140, height: 14, marginBottom: 16 }} />
              <div className="skeleton" style={{ width: "68%", height: 32, marginBottom: 24 }} />
              <div className="skeleton" style={{ width: 180, height: 42 }} />
            </div>
          )}

          {(!resolvedContest && !isLoading) || isEnded ? (
            <section
              className="hero-card"
              aria-label={isEnded ? "Contest ended" : "Contest not found"}
            >
              <div className="flex items-center gap-2.5 mb-4">
                {resolvedContest ? (
                  <>
                    <PlatformLogo platform={resolvedContest.platform} size={32} />
                    <span className="row-platform">{resolvedContest.platform}</span>
                  </>
                ) : null}
                <span className="badge-estimated">
                  {isEnded ? "ENDED" : "NOT FOUND"}
                </span>
              </div>
              <h1 className="h1 mb-3">
                {isEnded && resolvedContest
                  ? `${resolvedContest.name} has ended`
                  : "Contest ended or not found"}
              </h1>
              <p
                className="text-sm leading-relaxed mb-6"
                style={{ color: "var(--text-secondary)" }}
              >
                {isEnded
                  ? "This contest has finished and is no longer active on the live schedule."
                  : "We couldn't find this contest on the current upcoming schedule — it may have already ended or its URL changed."}
              </p>
              <Link href="/" transitionTypes={["nav-back"]} className="btn-primary">
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Browse active contests</span>
              </Link>
            </section>
          ) : null}

          {resolvedContest && !isEnded && (
            <article className="space-y-6">
              <section className="hero-card !mb-0">
                {/* Shared-element morph target matching dashboard row */}
                <ViewTransition name={`contest-${slug}`} share="morph" default="none">
                  <div className="mb-5">
                    <div className="flex items-center gap-2.5 flex-wrap mb-3">
                      <PlatformLogo platform={resolvedContest.platform} size={36} />
                      <span
                        className="text-xs font-semibold uppercase tracking-widest"
                        style={{
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-heading)",
                          letterSpacing: "0.12em",
                        }}
                      >
                        {resolvedContest.platform}
                      </span>

                      <span className="chip !cursor-default !min-h-[24px] !py-0.5 text-[11px] font-mono uppercase">
                        {resolvedContest.kind}
                      </span>

                      {resolvedContest.confidence === "estimated" && (
                        <span className="badge-estimated">EST.</span>
                      )}

                      {isLive && (
                        <span className="status-pill ok ml-auto">
                          <span
                            className="live-dot"
                            style={{ width: 6, height: 6 }}
                            aria-hidden="true"
                          />
                          LIVE NOW
                        </span>
                      )}
                    </div>

                    <h1
                      className="font-heading leading-tight"
                      style={{
                        fontFamily: "var(--font-heading)",
                        fontSize: "clamp(1.35rem, 3.5vw, 2.1rem)",
                        fontWeight: 700,
                        color: "var(--text-primary)",
                      }}
                    >
                      {resolvedContest.name}
                    </h1>
                  </div>
                </ViewTransition>

                {/* Estimated disclaimer note */}
                {resolvedContest.confidence === "estimated" && (
                  <div
                    className="setup-banner flex items-start gap-2.5 mb-5"
                    role="note"
                  >
                    <AlertTriangle
                      size={15}
                      className="flex-shrink-0 mt-0.5"
                      style={{ color: "var(--text-amber)" }}
                      aria-hidden="true"
                    />
                    <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      <strong>Estimated schedule:</strong> Generated from{" "}
                      {resolvedContest.platform}&apos;s recurring cadence until officially published.
                      The external link points to the platform&apos;s contests directory and upgrades
                      automatically once confirmed.
                    </p>
                  </div>
                )}

                {/* Big live countdown */}
                <div className="mb-6">
                  <span
                    className="block text-[11px] font-mono uppercase tracking-widest mb-1.5"
                    style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
                  >
                    {isLive ? "Contest ends in" : "Contest starts in"}
                  </span>
                  <CountdownDisplay
                    targetMs={isLive ? resolvedContest.endMs : resolvedContest.startMs}
                    className="text-3xl sm:text-4xl font-semibold"
                    urgent={isLive ? false : undefined}
                  />
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-3 items-center">
                  {resolvedContest.url ? (
                    <a
                      href={resolvedContest.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      <span>Open on {resolvedContest.platform}</span>
                    </a>
                  ) : (
                    <span className="btn-ghost opacity-60 cursor-not-allowed">
                      Link unavailable
                    </span>
                  )}

                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setFocusOpen(true)}
                  >
                    <Maximize2 size={14} aria-hidden="true" />
                    <span>Focus Mode</span>
                  </button>

                  <ReminderControl
                    contest={resolvedContest}
                    isScheduled={remindedSet.has(resolvedContest.id)}
                    onScheduleNotif={handleScheduleNotif}
                    variant="button"
                  />

                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() =>
                      window.open(googleCalendarUrl(resolvedContest), "_blank", "noopener")
                    }
                  >
                    <CalendarPlus size={14} aria-hidden="true" />
                    <span>Calendar</span>
                  </button>

                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => downloadICS(resolvedContest)}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>.ics</span>
                  </button>
                </div>
              </section>

              {/* Schedule details: User TZ + IST + Duration */}
              <section
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                aria-label="Schedule details"
              >
                <div className="detail-stat-card">
                  <span className="detail-stat-label">
                    Your timezone ({userZoneAbbr})
                  </span>
                  <p className="detail-stat-value">
                    {formatDisplayTime(resolvedContest.startMs, timezone)}
                  </p>
                  <p className="detail-stat-sub">
                    Ends {formatDisplayTime(resolvedContest.endMs, timezone)}
                  </p>
                </div>

                <div className="detail-stat-card">
                  <span className="detail-stat-label">IST (Asia/Kolkata)</span>
                  <p className="detail-stat-value">
                    {formatDisplayTime(resolvedContest.startMs, "Asia/Kolkata")}
                  </p>
                  <p className="detail-stat-sub">
                    Ends {formatDisplayTime(resolvedContest.endMs, "Asia/Kolkata")}
                  </p>
                </div>

                <div className="detail-stat-card">
                  <span className="detail-stat-label">Duration & Format</span>
                  <p className="detail-stat-value flex items-center gap-1.5">
                    <Clock size={14} aria-hidden="true" />
                    <span>{formatDuration(resolvedContest.durationSec)}</span>
                  </p>
                  <p className="detail-stat-sub capitalize">
                    {resolvedContest.kind} · {resolvedContest.confidence}
                  </p>
                </div>
              </section>

              {/* Clashing contests */}
              <section
                className="detail-stat-card"
                aria-label="Overlapping and clashing contests"
              >
                <h2 className="detail-stat-label mb-3">
                  Schedule clashes ({clashes.length})
                </h2>

                {clashes.length === 0 ? (
                  <p
                    className="text-xs font-mono flex items-center gap-2"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <CheckCircle2
                      size={14}
                      style={{ color: "var(--live-text)" }}
                      aria-hidden="true"
                    />
                    <span>No overlapping short contests during this window.</span>
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {clashes.map((clash) => {
                      const clashSlug = contestToSlug(clash);
                      return (
                        <li key={clash.id}>
                          <Link
                            href={`/contests/${clashSlug}`}
                            transitionTypes={["nav-forward"]}
                            className="flex items-center justify-between gap-3 p-2.5 rounded border transition-colors hover:border-[var(--border-amber)]"
                            style={{
                              borderColor: "var(--border)",
                              background: "var(--bg-overlay)",
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlatformLogo platform={clash.platform} size={28} />
                              <div className="min-w-0">
                                <p
                                  className="text-xs font-semibold truncate"
                                  style={{ color: "var(--text-primary)" }}
                                >
                                  {clash.name}
                                </p>
                                <p
                                  className="text-[11px] font-mono"
                                  style={{ color: "var(--text-muted)" }}
                                >
                                  {clash.platform} · {formatDisplayTime(clash.startMs, timezone)}
                                </p>
                              </div>
                            </div>
                            <span className="text-[11px] font-mono text-[var(--text-amber)] flex-shrink-0">
                              {formatDuration(clash.durationSec)}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Practice before this contest */}
              <PracticeBeforeList contest={resolvedContest} tz={timezone} />
            </article>
          )}
        </main>

        <footer
          className="border-hairline-t safe-x"
          style={{ padding: "20px 0 max(20px, env(safe-area-inset-bottom))" }}
          role="contentinfo"
        >
          <div className="container flex flex-col sm:flex-row items-center justify-between gap-3">
            <Link href="/" transitionTypes={["nav-back"]} aria-label="ContestBell">
              <BrandLogo variant="footer" />
            </Link>
            <p
              className="text-xs text-center"
              style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
            >
              All times shown in{" "}
              <span style={{ color: "var(--text-amber)" }}>{userZoneAbbr}</span>
            </p>
            <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1" aria-label="Footer links">
              <Link
                href="/about"
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                About &amp; data sources
              </Link>
              <Link
                href="/privacy"
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                Terms
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </ViewTransition>
  );
}
