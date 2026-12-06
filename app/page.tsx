"use client";

import Image from "next/image";
import Link from "next/link";
import useSWR from "swr";
import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from "react";
import { Contest, ApiResponse, ContestSection } from "@/app/types";
import {
  categorizeContest,
  isAlertZone,
  getZoneAbbr,
  normalizeTimezone,
  playBellChime,
  playFranticBell,
  detectTimezone,
  loadAttendance,
  toggleGoing,
  markAttended,
  countdownToTabTitle,
  setRedDotFavicon,
  restoreFavicon,
  fireConfetti,
} from "@/lib/utils";
import { calibrateServerClock, useNow } from "@/lib/now";
import { rankHeroContests } from "@/lib/priority";
import { localPrefs, PREFS_CHANGE_EVENT } from "@/lib/prefs";
import PlatformFilters from "@/components/PlatformFilters";
import ContestSectionComponent from "@/components/ContestSection";
import StatusBar from "@/components/StatusBar";
import { EstimatedDataBanner, NotifDisclaimer } from "@/components/Banners";
import { SectionSkeleton, ErrorState } from "@/components/LoadingStates";
import HeroCard from "@/components/HeroCard";
import PlatformMarquee from "@/components/PlatformMarquee";
import CommandPalette from "@/components/CommandPalette";
import TzPicker from "@/components/TzPicker";
import ContestMode from "@/components/ContestMode";
import StreakCard from "@/components/StreakCard";
import { RefreshCw, Sun, Moon, Terminal, Volume2, VolumeX, Bell } from "lucide-react";

// ─── Constants ────────────────────────────────────────────────────────────────
const SECTIONS: ContestSection[] = [
  "live",
  "today",
  "tomorrow",
  "this-week",
  "later",
  "long-running",
];
const STORAGE_THEME = "cb-theme";
const STORAGE_SOUND = "cb-sound";

const UI_PREFS_EVENT = "cb-ui-prefs-change";

function notifyUiPrefs(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(UI_PREFS_EVENT));
  }
}

function subscribeClientPrefs(listener: () => void): () => void {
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

// ─── Theme helpers ─────────────────────────────────────────────────────────────
function applyTheme(theme: "dark" | "light", x?: number, y?: number) {
  const next = document.documentElement;
  if (
    document.startViewTransition &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  ) {
    if (x !== undefined && y !== undefined) {
      next.style.setProperty("--vt-x", `${x}px`);
      next.style.setProperty("--vt-y", `${y}px`);
    }
    document.startViewTransition(() => {
      next.setAttribute("data-theme", theme);
    });
  } else {
    next.setAttribute("data-theme", theme);
  }
  try {
    localStorage.setItem(STORAGE_THEME, theme);
    notifyUiPrefs();
  } catch {}
}

function getInitialTheme(): "dark" | "light" {
  if (typeof window === "undefined") return "dark";
  try {
    const s = localStorage.getItem(STORAGE_THEME);
    if (s === "dark" || s === "light") return s;
  } catch {}
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Konami code sequence
const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

// ─── Fetcher with server clock calibration ────────────────────────────────────
async function contestsFetcher(url: string): Promise<ApiResponse> {
  const requestStartLocalMs = Date.now();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as ApiResponse;
  const responseEndLocalMs = Date.now();

  calibrateServerClock({
    serverTimeMs: json.serverTime,
    dateHeader: res.headers.get("Date"),
    requestStartLocalMs,
    responseEndLocalMs,
  });

  return json;
}

// ─── Toast system ─────────────────────────────────────────────────────────────
interface Toast {
  id: string;
  message: string;
  type: "info" | "roast";
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function HomePage() {
  const nowMs = useNow();
  const mounted = nowMs !== null;

  const {
    data,
    error: swrError,
    isLoading,
    isValidating,
    mutate,
  } = useSWR<ApiResponse>("/api/contests", contestsFetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    dedupingInterval: 2_000,
    focusThrottleInterval: 2_000,
  });

  const platformsJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getSelectedPlatforms()),
    () => "[]"
  );
  const selectedPlatforms = useMemo(
    () => JSON.parse(platformsJson) as string[],
    [platformsJson]
  );
  const setSelectedPlatforms = useCallback((platforms: string[]) => {
    localPrefs.setSelectedPlatforms(platforms);
  }, []);

  const timezone = useSyncExternalStore(
    subscribeClientPrefs,
    () => {
      const stored = localPrefs.getTimezone();
      return stored ? normalizeTimezone(stored) : detectTimezone();
    },
    () => "Asia/Kolkata"
  );
  const setTimezone = useCallback((tz: string) => {
    localPrefs.setTimezone(normalizeTimezone(tz));
  }, []);

  const remindersJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(localPrefs.getReminders()),
    () => "[]"
  );
  const notifScheduled = useMemo(
    () => new Set(JSON.parse(remindersJson) as string[]),
    [remindersJson]
  );

  const theme = useSyncExternalStore<"dark" | "light">(
    subscribeClientPrefs,
    () => getInitialTheme(),
    () => "dark"
  );

  const [cmdOpen, setCmdOpen] = useState(false);
  const [bellRinging, setBellRinging] = useState(false);
  const soundRaw = useSyncExternalStore(
    subscribeClientPrefs,
    () => {
      try {
        return localStorage.getItem(STORAGE_SOUND) === "true" ? "true" : "false";
      } catch {
        return "false";
      }
    },
    () => "false"
  );
  const soundOn = soundRaw === "true";

  const [contestModeContest, setContestModeContest] = useState<Contest | null>(null);
  const attendanceJson = useSyncExternalStore(
    subscribeClientPrefs,
    () => JSON.stringify(loadAttendance()),
    () => '{"going":[],"attended":[]}'
  );
  const attendance = useMemo(
    () => JSON.parse(attendanceJson) as { going: string[]; attended: string[] },
    [attendanceJson]
  );
  const goingSet = useMemo(() => new Set(attendance.going), [attendance.going]);
  const attendedSet = useMemo(() => new Set(attendance.attended), [attendance.attended]);
  const streak = attendance.attended.length;

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [scrollProgress, setScrollProgress] = useState(0);

  const bellTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const konamiSeq = useRef<string[]>([]);
  const toastFired1h = useRef<Set<string>>(new Set());
  const toastFired10m = useRef<Set<string>>(new Set());
  const skippedCount = useRef(0);

  const addToast = useCallback((message: string, type: "info" | "roast") => {
    const id = `toast-${Date.now()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 6000);
  }, []);

  // ─── Scroll progress bar ─────────────────────────────────────────────────────
  useEffect(() => {
    const handler = () => {
      const el = document.documentElement;
      const scrolled = el.scrollTop / (el.scrollHeight - el.clientHeight);
      setScrollProgress(isNaN(scrolled) ? 0 : scrolled);
    };
    window.addEventListener("scroll", handler, { passive: true });
    return () => window.removeEventListener("scroll", handler);
  }, []);

  // ─── Bell ringing logic + sound toasts (driven by shared clock) ──────────────
  const tenSecBucket = nowMs !== null ? Math.floor(nowMs / 10_000) : null;
  useEffect(() => {
    if (!data || nowMs === null || tenSecBucket === null) return;

    const alerting = data.contests.some(
      (c) =>
        (c.endMs > nowMs && categorizeContest(c, timezone, nowMs) === "live") ||
        isAlertZone(c, nowMs)
    );
    if (alerting) {
      const startT = setTimeout(() => setBellRinging(true), 0);
      if (bellTimer.current) clearTimeout(bellTimer.current);
      bellTimer.current = setTimeout(() => setBellRinging(false), 800);
      return () => {
        clearTimeout(startT);
        if (bellTimer.current) clearTimeout(bellTimer.current);
      };
    }

    if (soundOn) {
      for (const c of data.contests) {
        const diff = c.startMs - nowMs;
        if (
          diff > 0 &&
          diff < 65 * 60 * 1000 &&
          diff > 59 * 60 * 1000 &&
          !toastFired1h.current.has(c.id)
        ) {
          toastFired1h.current.add(c.id);
          playBellChime();
          const t = setTimeout(
            () => addToast(`Yo bro, ${c.platform} ${c.name} in 1 hour. 🔔`, "info"),
            0
          );
          return () => clearTimeout(t);
        }
        if (
          diff > 0 &&
          diff < 11 * 60 * 1000 &&
          diff > 9 * 60 * 1000 &&
          !toastFired10m.current.has(c.id)
        ) {
          toastFired10m.current.add(c.id);
          playBellChime();
          const t = setTimeout(
            () => addToast(`Bro. BRO. ${c.name} is starting. GO! 🚨`, "roast"),
            0
          );
          return () => clearTimeout(t);
        }
      }

      if (skippedCount.current >= 3) {
        const count = skippedCount.current;
        skippedCount.current = 0;
        const t = setTimeout(
          () => addToast(`Bro you've skipped ${count} contests in a row. Are you okay? 💀`, "roast"),
          0
        );
        return () => clearTimeout(t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, timezone, soundOn, tenSecBucket, addToast]);

  // ─── Tab title + favicon countdown (driven by shared clock) ──────────────────
  useEffect(() => {
    if (!data || nowMs === null) return;

    const upcoming = data.contests
      .filter((c) => {
        const diff = c.startMs - nowMs;
        return diff > 0 && diff < 24 * 3600 * 1000;
      })
      .sort((a, b) => a.startMs - b.startMs);

    if (upcoming.length === 0) {
      document.title = "ContestBell — Never Miss a Contest";
      restoreFavicon();
      return;
    }

    const next = upcoming[0];
    const diff = next.startMs - nowMs;
    const cdStr = countdownToTabTitle(diff);
    document.title = `(${cdStr}) ContestBell`;

    if (diff < 15 * 60 * 1000) {
      setRedDotFavicon();
    } else {
      restoreFavicon();
    }
  }, [data, nowMs]);

  useEffect(() => {
    return () => {
      document.title = "ContestBell — Never Miss a Contest";
      restoreFavicon();
    };
  }, []);

  // ─── Keyboard shortcuts + Konami ─────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setContestModeContest(null);
      }

      // Konami code
      konamiSeq.current = [...konamiSeq.current, e.key].slice(-KONAMI.length);
      if (konamiSeq.current.join(",") === KONAMI.join(",")) {
        konamiSeq.current = [];
        playFranticBell();
        fireConfetti(0.5, 0.5);
        setBellRinging(true);
        setTimeout(() => setBellRinging(false), 2000);
        addToast("🎉 Konami code activated! You found the easter egg, bro!", "roast");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [addToast]);

  // ─── Theme toggle ─────────────────────────────────────────────────────────────
  const toggleTheme = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      const next = theme === "dark" ? "light" : "dark";
      applyTheme(next, e.clientX, e.clientY);
    },
    [theme]
  );

  // ─── Notification scheduling ──────────────────────────────────────────────────
  const handleScheduleNotif = useCallback(async (contest: Contest) => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      alert("Browser notifications aren't supported. Use the Calendar button.");
      return;
    }
    let perm = Notification.permission;
    if (perm === "default") perm = await Notification.requestPermission();
    if (perm !== "granted") {
      alert("Notifications blocked. Use the Calendar or .ics buttons instead.");
      return;
    }
    const start = contest.startMs ?? Date.parse(contest.startTime);
    const now = Date.now();
    let scheduled = false;

    const schedule = (delay: number, title: string, body: string) => {
      if (delay > 0) {
        setTimeout(() => {
          new Notification(title, {
            body,
            icon: "/brand/app-icon.png",
            tag: `${contest.id}-${delay}`,
          });
        }, delay);
        scheduled = true;
      }
    };

    schedule(
      start - 24 * 3600 * 1000 - now,
      `Tomorrow: ${contest.name}`,
      `${contest.platform} contest is tomorrow.`
    );
    schedule(
      start - 15 * 60 * 1000 - now,
      `Starting soon: ${contest.name}`,
      `${contest.platform} contest starts in 15 minutes!`
    );

    if (scheduled) {
      localPrefs.addReminder(contest.id);
    } else {
      alert("Contest starts in less than 15 minutes — check it now!");
    }
  }, []);

  // ─── Attendance handlers ──────────────────────────────────────────────────────
  const handleToggleGoing = useCallback((contest: Contest) => {
    toggleGoing(contest.id);
    notifyUiPrefs();
  }, []);

  const handleMarkAttended = useCallback(
    (contest: Contest) => {
      if (attendedSet.has(contest.id)) return;
      markAttended(contest.id);
      notifyUiPrefs();
      fireConfetti(0.5, 0.5);
      addToast("🎯 Nice one! Contest attended. Streak updated!", "info");
    },
    [attendedSet, addToast]
  );

  const handleContestMode = useCallback((contest: Contest) => {
    setContestModeContest(contest);
  }, []);

  // ─── Filter + group contests (live-reactive, drops ended contests) ────────────
  const rawContests = data?.contests ?? [];
  const effectiveNow = nowMs ?? data?.serverTime ?? 0;
  const activeContests =
    nowMs !== null
      ? rawContests.filter((c) => c.endMs > nowMs)
      : rawContests;

  const filtered =
    selectedPlatforms.length === 0
      ? activeContests
      : activeContests.filter((c) => selectedPlatforms.includes(c.platform));

  const grouped = SECTIONS.reduce(
    (acc, s) => {
      acc[s] = filtered.filter((c) => categorizeContest(c, timezone, effectiveNow) === s);
      return acc;
    },
    {} as Record<ContestSection, Contest[]>
  );

  // Hero ranking using pure priority engine
  const heroRanking = rankHeroContests(activeContests, {
    nowMs: effectiveNow,
    selectedPlatforms,
    remindedIds: notifScheduled,
  });

  const liveCount = grouped["live"]?.length ?? 0;
  const hasEstimated = activeContests.some((c) => c.confidence === "estimated");
  const hasError =
    data?.status.primary === "error" || data?.status.supplemental === "error";
  const loading = isLoading && !data;
  const errorMessage = swrError
    ? "Some platforms are temporarily unavailable. Refresh to retry."
    : null;
  const zoneLabel = mounted ? getZoneAbbr(timezone) : "IST";

  // ─── Render ───────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Contest Mode overlay */}
      {contestModeContest && (
        <ContestMode
          contest={contestModeContest}
          onClose={() => setContestModeContest(null)}
        />
      )}

      {/* ─── Command palette ──────────────────────────────────────────────────── */}
      <CommandPalette
        isOpen={cmdOpen}
        onClose={() => setCmdOpen(false)}
        selectedPlatforms={selectedPlatforms}
        onSelectPlatform={setSelectedPlatforms}
      />

      {/* ─── Scroll progress bar ───────────────────────────────────────────────── */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          height: 3,
          width: `${scrollProgress * 100}%`,
          background: "var(--amber)",
          zIndex: 1000,
          transition: "width 0.1s ease",
          transformOrigin: "left",
        }}
      />

      {/* ─── Header ───────────────────────────────────────────────────────────── */}
      <header className="site-header" role="banner">
        <div
          className="container flex items-center gap-2 sm:gap-4 safe-x"
          style={{ height: 56 }}
        >
          {/* Logo — swings on hover, rings when live */}
          <Link
            href="/"
            className={`bell-logo flex-shrink-0 ${bellRinging ? "ringing" : ""}`}
            aria-label="ContestBell — home"
          >
            {mounted ? (
              <Image
                src={theme === "dark" ? "/brand/logo-dark.png" : "/brand/logo-light.png"}
                alt="ContestBell"
                width={140}
                height={40}
                priority
                style={{ height: 40, width: "auto" }}
              />
            ) : (
              <Image
                src="/brand/logo-dark.png"
                alt="ContestBell"
                width={140}
                height={40}
                priority
                style={{ height: 40, width: "auto" }}
              />
            )}
          </Link>

          {/* Live badge */}
          {liveCount > 0 && mounted && (
            <span
              className="status-pill ok hidden sm:inline-flex"
              aria-live="polite"
              aria-label={`${liveCount} contest${liveCount > 1 ? "s" : ""} live now`}
            >
              <span className="live-dot" style={{ width: 6, height: 6 }} aria-hidden="true" />
              {liveCount} live
            </span>
          )}

          {/* Streak badge */}
          {streak > 0 && mounted && (
            <span
              className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono"
              style={{ color: "var(--amber)", fontFamily: "var(--font-mono)" }}
              title={`${streak} contests attended`}
            >
              🔥 {streak}
            </span>
          )}

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Share streak card */}
            {streak > 0 && mounted && (
              <div className="hidden sm:block">
                <StreakCard streak={streak} attended={attendedSet.size} />
              </div>
            )}

            {/* Command palette trigger */}
            <button
              className="btn-ghost hidden sm:inline-flex"
              onClick={() => setCmdOpen(true)}
              aria-label="Ctrl K — Open command palette"
              title="Ctrl K"
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
            >
              <Terminal size={13} aria-hidden="true" />
              <span>Ctrl K</span>
            </button>
            <button
              className="btn-icon sm:hidden"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette"
            >
              <Terminal size={15} />
            </button>

            {/* Sound toggle */}
            <button
              className="btn-icon"
              onClick={() => {
                try {
                  localStorage.setItem(STORAGE_SOUND, String(!soundOn));
                  notifyUiPrefs();
                } catch {}
              }}
              aria-label={soundOn ? "Mute sound" : "Enable bell sound"}
              title={soundOn ? "Sound on" : "Sound off"}
            >
              {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>

            {/* Timezone picker */}
            {mounted && <TzPicker value={timezone} onChange={setTimezone} />}

            {/* Refresh */}
            <button
              className="btn-icon"
              onClick={() => void mutate()}
              disabled={isValidating}
              aria-label="Refresh contests"
            >
              <RefreshCw
                size={14}
                aria-hidden="true"
                style={{ animation: isValidating ? "spin 1s linear infinite" : "none" }}
              />
            </button>

            {/* Theme toggle */}
            <button
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {theme === "dark" ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ─── Main ─────────────────────────────────────────────────────────────── */}
      <main className="container safe-x" style={{ paddingTop: 32, paddingBottom: 64 }}>
        {/* Platform marquee */}
        <div style={{ marginBottom: 32 }}>
          <PlatformMarquee />
        </div>

        {/* Hero card — priority-ranked next up (client-rendered to avoid hydration mismatch) */}
        {!loading && heroRanking.primary && mounted && (
          <HeroCard
            contest={heroRanking.primary}
            reason={heroRanking.reason}
            tz={timezone}
            onContestMode={handleContestMode}
          />
        )}

        {/* Hero skeleton */}
        {loading && (
          <div
            className="hero-card"
            style={{ marginBottom: 32, minHeight: 200 }}
            aria-hidden="true"
          >
            <div className="skeleton" style={{ width: 100, height: 12, marginBottom: 16 }} />
            <div className="skeleton" style={{ width: "60%", height: 28, marginBottom: 24 }} />
            <div className="skeleton" style={{ width: 80, height: 36, marginBottom: 20 }} />
            <div className="flex gap-3">
              <div className="skeleton" style={{ width: 110, height: 36, borderRadius: 4 }} />
              <div className="skeleton" style={{ width: 90, height: 36, borderRadius: 4 }} />
            </div>
          </div>
        )}

        {/* Banners */}
        {data && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 24 }}>
            <EstimatedDataBanner show={hasEstimated} />
            {hasError && (
              <div
                className="setup-banner flex gap-3 items-start"
                role="alert"
                style={{ borderColor: "var(--border)", background: "var(--bg-raised)" }}
              >
                <Bell
                  size={14}
                  style={{ color: "var(--text-muted)", flexShrink: 0, marginTop: 2 }}
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Some platforms are temporarily unavailable — showing available data.
                </p>
              </div>
            )}
            <NotifDisclaimer />
          </div>
        )}

        {/* ─── Toolbar row ────────────────────────────────────────────────────── */}
        <div style={{ marginBottom: 24 }}>
          <div
            className="flex items-center gap-3 flex-wrap"
            style={{ marginBottom: 14 }}
          >
            <span
              className="text-[10px] font-mono uppercase tracking-widest"
              style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
            >
              Filter
            </span>
            {data && (
              <span
                className="ml-auto mono-sm"
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  color: "var(--text-muted)",
                }}
              >
                {filtered.length} contest{filtered.length !== 1 ? "s" : ""}
                {selectedPlatforms.length > 0 ? ` · ${selectedPlatforms.length} platforms` : ""}
              </span>
            )}
          </div>
          <PlatformFilters
            selected={selectedPlatforms}
            onChange={setSelectedPlatforms}
          />
        </div>

        {/* Status bar */}
        {data && mounted && (
          <div style={{ marginBottom: 32 }}>
            <StatusBar
              primary={data.status.primary}
              supplemental={data.status.supplemental}
              cachedAt={data.cachedAt}
            />
          </div>
        )}

        {/* ─── Content ─────────────────────────────────────────────────────────── */}
        {loading && (
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <SectionSkeleton count={3} />
            <SectionSkeleton count={4} />
          </div>
        )}

        {errorMessage && !data && (
          <ErrorState message={errorMessage} onRetry={() => void mutate()} />
        )}

        {data && mounted && (
          <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
            {SECTIONS.map((section) => (
              <ContestSectionComponent
                key={section}
                section={section}
                contests={grouped[section] ?? []}
                tz={timezone}
                notifScheduled={notifScheduled}
                onScheduleNotif={handleScheduleNotif}
                goingSet={goingSet}
                attendedSet={attendedSet}
                onToggleGoing={handleToggleGoing}
                onMarkAttended={handleMarkAttended}
                onContestMode={handleContestMode}
              />
            ))}
          </div>
        )}

        {/* Show skeleton while timezone not yet mounted */}
        {data && !mounted && (
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <SectionSkeleton count={4} />
          </div>
        )}
      </main>

      {/* ─── Footer ───────────────────────────────────────────────────────────── */}
      <footer
        className="border-hairline-t safe-x"
        style={{ padding: "20px 0 max(20px, env(safe-area-inset-bottom))" }}
        role="contentinfo"
      >
        <div className="container flex flex-col sm:flex-row items-center justify-between gap-3">
          <Link href="/" aria-label="ContestBell">
            {mounted ? (
              <Image
                src={theme === "dark" ? "/brand/logo-dark.png" : "/brand/logo-light.png"}
                alt="ContestBell"
                width={100}
                height={24}
                style={{ height: 22, width: "auto", opacity: 0.6 }}
              />
            ) : (
              <Image
                src="/brand/logo-dark.png"
                alt="ContestBell"
                width={100}
                height={24}
                style={{ height: 22, width: "auto", opacity: 0.6 }}
              />
            )}
          </Link>
          <p
            className="text-xs text-center"
            style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
          >
            All times shown in{" "}
            <span style={{ color: "var(--text-amber)" }}>{zoneLabel}</span> · Refreshes every 60s
          </p>
          <Link
            href="/about"
            style={{
              color: "var(--text-muted)",
              fontFamily: "var(--font-mono)",
              fontSize: "0.7rem",
              textDecoration: "underline",
            }}
          >
            About & data sources
          </Link>
        </div>
      </footer>

      {/* ─── Toast notifications ───────────────────────────────────────────────── */}
      <div
        role="region"
        aria-live="polite"
        aria-label="Notifications"
        style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          zIndex: 600,
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxWidth: 340,
        }}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="alert"
            style={{
              background:
                toast.type === "roast" ? "rgba(30,10,5,0.95)" : "var(--bg-raised)",
              border: `1px solid ${
                toast.type === "roast" ? "var(--border-amber)" : "var(--border-hover)"
              }`,
              borderRadius: "var(--radius-md)",
              padding: "12px 16px",
              fontFamily: "var(--font-ui)",
              fontSize: "0.875rem",
              color: "var(--text-primary)",
              boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
              animation: "slide-in-toast 0.25s var(--ease-out-expo) both",
            }}
          >
            {toast.message}
          </div>
        ))}
      </div>

      {/* Spin keyframe for RefreshCw + toast slide-in */}
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes slide-in-toast {
          from { transform: translateX(110%); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
      `}</style>
    </>
  );
}
