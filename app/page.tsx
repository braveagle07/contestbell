"use client";

import {
  ViewTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  Bell,
  CalendarPlus,
  Crosshair,
  Download,
  ListChecks,
  Search,
  Star,
} from "lucide-react";
import { Contest, ContestSection } from "@/app/types";
import {
  categorizeContest,
  countdownToTabTitle,
  downloadICS,
  formatDisplayTime,
  formatDuration,
  getDateStringInTz,
  restoreFavicon,
  setRedDotFavicon,
} from "@/lib/utils";
import { rankHeroContests } from "@/lib/priority";
import { computeTension } from "@/lib/motion";
import { canNotifyContest } from "@/lib/prefs";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import LivingField from "@/components/LivingField";
import TimeRibbon from "@/components/TimeRibbon";
import CalendarMiniMonth from "@/components/CalendarMiniMonth";
import PlatformFilters from "@/components/PlatformFilters";
import ContestSectionComponent from "@/components/ContestSection";
import StatusBar from "@/components/StatusBar";
import { EstimatedDataBanner, NotifDisclaimer } from "@/components/Banners";
import { SectionSkeleton, ErrorState } from "@/components/LoadingStates";
import HeroCard from "@/components/HeroCard";
import { PageHeader } from "@/components/LayoutPrimitives";
import PlatformMarquee from "@/components/PlatformMarquee";
import ContestMode from "@/components/ContestMode";
import PlatformLogo from "@/components/PlatformLogo";

const SECTIONS: ContestSection[] = [
  "live",
  "today",
  "tomorrow",
  "this-week",
  "later",
  "long-running",
];

interface Toast {
  id: string;
  message: string;
  type: "info" | "roast";
}

export default function HomePage() {
  const {
    data,
    error: swrError,
    isLoading,
    isValidating,
    mutate,
    nowMs,
    mounted,
    activeContests,
    availablePlatforms,
  } = useContestData();

  const auth = useAuth();
  const {
    timezone,
    selectedPlatforms,
    setSelectedPlatforms,
    notifScheduled,
    getContestOffsets,
    toggleContestOffset,
    favoritesSet,
    mutedSet,
    soundOn,
    toggleFavorite,
    toggleMute,
    scheduleNotification,
  } = useClientPrefs();

  const [searchQuery, setSearchQuery] = useState("");
  const [mobileTab, setMobileTab] = useState<"upcoming" | "timeline">("upcoming");
  const [selectedTimelineDate, setSelectedTimelineDate] = useState<string | null>(null);
  const [strikeSeq, setStrikeSeq] = useState(0);
  const [highlightedContestId, setHighlightedContestId] = useState<string | null>(null);
  const [contestModeContest, setContestModeContest] = useState<Contest | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const seenUpcomingRef = useRef<Set<string>>(new Set());
  const struckLiveRef = useRef<Set<string>>(new Set());
  const toastFired1h = useRef<Set<string>>(new Set());
  const toastFired10m = useRef<Set<string>>(new Set());

  const addToast = useCallback((message: string, type: "info" | "roast" = "info") => {
    const id = `toast-${Date.now()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 6000);
  }, []);

  // Bell Physics strike strictly for confirmed non-muted live transitions
  useEffect(() => {
    if (!data || nowMs === null) return;

    let shouldStrike = false;
    for (const c of data.contests) {
      if (mutedSet.has(c.id) || !canNotifyContest(c)) continue;
      if (nowMs < c.startMs) {
        seenUpcomingRef.current.add(c.id);
      } else if (
        nowMs >= c.startMs &&
        nowMs < c.endMs &&
        seenUpcomingRef.current.has(c.id) &&
        !struckLiveRef.current.has(c.id)
      ) {
        struckLiveRef.current.add(c.id);
        shouldStrike = true;
      }
    }

    if (shouldStrike) {
      const t = setTimeout(() => setStrikeSeq((s) => s + 1), 0);
      return () => clearTimeout(t);
    }

    if (soundOn) {
      for (const c of data.contests) {
        if (mutedSet.has(c.id) || !canNotifyContest(c)) continue;
        const diff = c.startMs - nowMs;
        if (
          diff > 0 &&
          diff < 65 * 60 * 1000 &&
          diff > 59 * 60 * 1000 &&
          !toastFired1h.current.has(c.id)
        ) {
          toastFired1h.current.add(c.id);
          const t = setTimeout(() => {
            setStrikeSeq((s) => s + 1);
            addToast(`${c.platform} ${c.name} starts in 1 hour.`, "info");
          }, 0);
          return () => clearTimeout(t);
        }
        if (
          diff > 0 &&
          diff < 11 * 60 * 1000 &&
          diff > 9 * 60 * 1000 &&
          !toastFired10m.current.has(c.id)
        ) {
          toastFired10m.current.add(c.id);
          const t = setTimeout(() => {
            setStrikeSeq((s) => s + 1);
            addToast(`${c.name} is starting soon.`, "roast");
          }, 0);
          return () => clearTimeout(t);
        }
      }
    }
  }, [data, nowMs, soundOn, mutedSet, addToast]);

  // Tab title + favicon countdown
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

  const handleScheduleNotif = useCallback(
    (contest: Contest) => {
      void scheduleNotification(
        contest,
        (msg) => addToast(msg, "info"),
        () => setStrikeSeq((s) => s + 1)
      );
    },
    [scheduleNotification, addToast]
  );

  const effectiveNow = nowMs ?? data?.serverTime ?? 0;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeContests.filter((c) => {
      if (selectedPlatforms.length > 0 && !selectedPlatforms.includes(c.platform)) {
        return false;
      }
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.platform.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeContests, selectedPlatforms, searchQuery]);

  const grouped = useMemo(
    () =>
      SECTIONS.reduce(
        (acc, s) => {
          acc[s] = filtered.filter((c) => categorizeContest(c, timezone, effectiveNow) === s);
          return acc;
        },
        {} as Record<ContestSection, Contest[]>
      ),
    [filtered, timezone, effectiveNow]
  );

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

  const tension = useMemo(
    () =>
      computeTension(
        filtered.filter((c) => !mutedSet.has(c.id)),
        nowMs,
        notifScheduled
      ),
    [filtered, mutedSet, nowMs, notifScheduled]
  );

  const focusCandidate = heroRanking.primary ?? activeContests[0] ?? null;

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
      <LivingField tension={tension} />

      {contestModeContest && (
        <ContestMode
          contest={contestModeContest}
          tz={timezone}
          onClose={() => setContestModeContest(null)}
          onBellStrike={() => setStrikeSeq((s) => s + 1)}
        />
      )}

      <AppShell
        strikeSeq={strikeSeq}
        onBellStrike={() => setStrikeSeq((s) => s + 1)}
        liveCount={liveCount}
        availablePlatforms={availablePlatforms}
        onRefresh={() => void mutate()}
        isRefreshing={isValidating}
        mounted={mounted}
      >
        {/* Welcome Header & Honest Live Telemetry */}
        <section className="mb-8" aria-label="Dashboard overview">
          <PageHeader
            title={
              auth.user
                ? `Welcome back, ${(auth.profile?.displayName ?? auth.profile?.email?.split("@")[0] ?? "Coder").split(" ")[0]}`
                : "Command Center"
            }
            description={
              auth.user
                ? "Synced with Google · Track upcoming rounds, manage reminders, and open Focus Mode."
                : "Signed-out local workspace · Track upcoming rounds, star favorites, and open Focus Mode."
            }
            action={
              data && mounted ? (
                <StatusBar
                  primary={data.status.primary}
                  supplemental={data.status.supplemental}
                  cachedAt={data.cachedAt}
                  sourceHealth={data.sourceHealth}
                />
              ) : undefined
            }
          />

          {data && (
            <div className="grid grid-cols-3 gap-4">
              <div className="detail-stat-card">
                <span className="detail-stat-label">Upcoming</span>
                <p className="detail-stat-value text-lg">{activeContests.length}</p>
              </div>
              <div className="detail-stat-card">
                <span className="detail-stat-label">Live Now</span>
                <p
                  className="detail-stat-value text-lg"
                  style={{ color: liveCount > 0 ? "var(--live-text)" : "var(--text-primary)" }}
                >
                  {liveCount}
                </p>
              </div>
              <div className="detail-stat-card">
                <span className="detail-stat-label">Platforms</span>
                <p className="detail-stat-value text-lg">{availablePlatforms.length}</p>
              </div>
            </div>
          )}
        </section>

        {/* Top Workspace: Featured Contest + Focus Mode & Quick Actions */}
        {loading && (
          <div
            className="hero-card mb-6"
            style={{ minHeight: 200 }}
            aria-hidden="true"
          >
            <div className="skeleton" style={{ width: 110, height: 12, marginBottom: 16 }} />
            <div className="skeleton" style={{ width: "60%", height: 28, marginBottom: 24 }} />
            <div className="skeleton" style={{ width: 120, height: 36, marginBottom: 20 }} />
          </div>
        )}

        {!loading && heroRanking.primary && mounted && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-8 items-stretch">
            <div className="xl:col-span-2 flex flex-col">
              <HeroCard
                contest={heroRanking.primary}
                reason={heroRanking.reason}
                tz={timezone}
                notifScheduled={notifScheduled}
                onScheduleNotif={handleScheduleNotif}
                activeOffsets={getContestOffsets(heroRanking.primary.id)}
                onToggleOffset={(c, offset) =>
                  void toggleContestOffset(c, offset, (msg) => addToast(msg, "info"))
                }
                onContestMode={setContestModeContest}
              />
            </div>

            {/* Focus Mode Launcher + Quick Actions */}
            <div className="flex flex-col gap-3">
              {focusCandidate && (
                <section
                  className="detail-stat-card flex-1 flex flex-col justify-between"
                  aria-label="Focus Mode launcher"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="detail-stat-label !mb-0 inline-flex items-center gap-1.5">
                        <Crosshair size={12} aria-hidden="true" />
                        Focus Mode
                      </span>
                      <span className="badge-estimated">READY</span>
                    </div>
                    <div className="flex items-center gap-2.5 mb-2">
                      <PlatformLogo platform={focusCandidate.platform} size={28} />
                      <div className="min-w-0">
                        <p
                          className="text-sm font-semibold truncate"
                          style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                        >
                          {focusCandidate.name}
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: "var(--text-muted)" }}>
                          {formatDisplayTime(focusCandidate.startMs, timezone)} &middot;{" "}
                          {formatDuration(focusCandidate.durationSec)}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed mb-3" style={{ color: "var(--text-muted)" }}>
                      Distraction-free contest clock paired with the last three rounds of the same series.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn-primary w-full justify-center"
                    onClick={() => setContestModeContest(focusCandidate)}
                  >
                    <Crosshair size={14} aria-hidden="true" />
                    <span>Open Focus Mode</span>
                  </button>
                </section>
              )}

              <section className="detail-stat-card" aria-label="Quick actions">
                <span className="detail-stat-label">Quick Actions</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="btn-ghost justify-start text-xs"
                    disabled={!focusCandidate}
                    onClick={() => focusCandidate && downloadICS(focusCandidate)}
                  >
                    <Download size={12} aria-hidden="true" />
                    <span>Export .ics</span>
                  </button>
                  <Link href="/reminders" className="btn-ghost justify-start text-xs">
                    <Bell size={12} aria-hidden="true" />
                    <span>Reminders ({notifScheduled.size})</span>
                  </Link>
                  <Link href="/favorites" className="btn-ghost justify-start text-xs">
                    <Star size={12} aria-hidden="true" />
                    <span>Favorites ({favoritesSet.size})</span>
                  </Link>
                  <Link href="/calendar" className="btn-ghost justify-start text-xs">
                    <CalendarPlus size={12} aria-hidden="true" />
                    <span>Calendar</span>
                  </Link>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* Banners */}
        {data && (
          <div className="flex flex-col gap-2.5 mb-6">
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

        {/* Single-list Platform Marquee */}
        <div className="mb-6">
          <PlatformMarquee platforms={availablePlatforms} />
        </div>

        {/* Upcoming Filters + Inline Search */}
        <section className="mb-5" aria-label="Filter upcoming contests">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-3">
            <div className="relative flex-1 max-w-sm">
              <Search
                size={13}
                aria-hidden="true"
                className="absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter contests by name or platform…"
                aria-label="Filter contests by name or platform"
                className="w-full pl-8 pr-3 py-1.5 rounded text-xs font-mono border outline-none focus:border-[var(--accent-primary)]"
                style={{
                  background: "var(--bg-raised)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            {data && (
              <span
                className="sm:ml-auto mono-sm"
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.75rem",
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
            platforms={availablePlatforms}
          />
        </section>

        {/* Mobile Tab Switcher: List vs Timeline (< 768px) */}
        <div
          className="flex md:hidden items-center gap-2 mb-4 p-1 rounded-md border"
          style={{ background: "var(--bg-raised)", borderColor: "var(--border)" }}
          role="tablist"
          aria-label="Mobile schedule view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "upcoming"}
            onClick={() => setMobileTab("upcoming")}
            className={`flex-1 py-1.5 px-3 rounded text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${mobileTab === "upcoming" ? "btn-primary !min-h-[32px]" : "text-[var(--text-secondary)]"
              }`}
          >
            <ListChecks size={13} aria-hidden="true" />
            <span>Upcoming</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "timeline"}
            onClick={() => setMobileTab("timeline")}
            className={`flex-1 py-1.5 px-3 rounded text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${mobileTab === "timeline" ? "btn-primary !min-h-[32px]" : "text-[var(--text-secondary)]"
              }`}
          >
            <CalendarPlus size={13} aria-hidden="true" />
            <span>Timeline</span>
          </button>
        </div>

        {/* Loading / Error */}
        {loading && (
          <div className="flex flex-col gap-8">
            <SectionSkeleton count={3} />
            <SectionSkeleton count={4} />
          </div>
        )}

        {errorMessage && !data && (
          <ErrorState message={errorMessage} onRetry={() => void mutate()} />
        )}

        {data && mounted && (
          <>
            {/* Upcoming Contest Sections (always visible on md+, gated by tab on mobile) */}
            <div className={mobileTab === "upcoming" ? "block" : "hidden md:block"}>
              <div className="flex flex-col gap-8">
                {SECTIONS.map((section) => (
                  <ContestSectionComponent
                    key={section}
                    section={section}
                    contests={grouped[section] ?? []}
                    tz={timezone}
                    notifScheduled={notifScheduled}
                    onScheduleNotif={handleScheduleNotif}
                    favoritesSet={favoritesSet}
                    onToggleFavorite={toggleFavorite}
                    mutedSet={mutedSet}
                    onToggleMute={toggleMute}
                    highlightedContestId={highlightedContestId}
                    onHoverContest={setHighlightedContestId}
                    onContestMode={setContestModeContest}
                  />
                ))}
              </div>
            </div>

            {/* Secondary Bottom Band: 32px gap above; equal-height Timeline + Mini-Month */}
            {filtered.length > 0 && (
              <div
                className={`mt-8 grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch ${mobileTab === "timeline" ? "block" : "hidden md:grid"
                  }`}
              >
                <div className="xl:col-span-2 min-w-0">
                  <TimeRibbon
                    contests={filtered}
                    tz={timezone}
                    nowMs={nowMs}
                    selectedDate={
                      selectedTimelineDate ??
                      (nowMs !== null ? getDateStringInTz(new Date(nowMs), timezone) : undefined)
                    }
                    onSelectDate={setSelectedTimelineDate}
                    highlightedContestId={highlightedContestId}
                    onHoverContest={setHighlightedContestId}
                    notifScheduled={notifScheduled}
                    onScheduleNotif={handleScheduleNotif}
                  />
                </div>
                <div className="min-w-0">
                  <CalendarMiniMonth
                    contests={activeContests}
                    tz={timezone}
                    nowMs={nowMs}
                    selectedDate={
                      selectedTimelineDate ??
                      (nowMs !== null ? getDateStringInTz(new Date(nowMs), timezone) : undefined)
                    }
                    onSelectDate={setSelectedTimelineDate}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {data && !mounted && (
          <div className="flex flex-col gap-8">
            <SectionSkeleton count={4} />
          </div>
        )}
      </AppShell>

      {/* Toasts */}
      <div
        role="region"
        aria-live="polite"
        aria-label="Notifications"
        style={{
          position: "fixed",
          bottom: 72,
          right: 20,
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
              background: "var(--bg-raised)",
              border: "1px solid var(--border-accent)",
              borderRadius: "var(--radius-md)",
              padding: "12px 16px",
              fontFamily: "var(--font-ui)",
              fontSize: "0.875rem",
              color: "var(--text-primary)",
              boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
            }}
          >
            {toast.message}
          </div>
        ))}
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </ViewTransition>
  );
}
