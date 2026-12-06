"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { Contest, ContestConfidence } from "@/app/types";
import { categorizeContest } from "@/lib/utils";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import PlatformFilters from "@/components/PlatformFilters";
import ContestSectionComponent from "@/components/ContestSection";
import ContestMode from "@/components/ContestMode";
import { SectionSkeleton, ErrorState } from "@/components/LoadingStates";

export default function AllContestsPage() {
  const {
    data,
    error,
    isLoading,
    isValidating,
    mutate,
    nowMs,
    mounted,
    activeContests,
    availablePlatforms,
  } = useContestData();

  const {
    timezone,
    selectedPlatforms,
    setSelectedPlatforms,
    notifScheduled,
    favoritesSet,
    mutedSet,
    toggleFavorite,
    toggleMute,
    scheduleNotification,
  } = useClientPrefs();

  const [query, setQuery] = useState("");
  const [confidenceFilter, setConfidenceFilter] = useState<"all" | ContestConfidence>("all");
  const [focusContest, setFocusContest] = useState<Contest | null>(null);

  const effectiveNow = nowMs ?? data?.serverTime ?? 0;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeContests.filter((c) => {
      if (selectedPlatforms.length > 0 && !selectedPlatforms.includes(c.platform)) {
        return false;
      }
      if (confidenceFilter !== "all" && c.confidence !== confidenceFilter) {
        return false;
      }
      if (q && !c.name.toLowerCase().includes(q) && !c.platform.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [activeContests, selectedPlatforms, confidenceFilter, query]);

  const sections = ["live", "today", "tomorrow", "this-week", "later", "long-running"] as const;

  return (
    <>
      {focusContest && (
        <ContestMode
          contest={focusContest}
          tz={timezone}
          onClose={() => setFocusContest(null)}
        />
      )}

      <AppShell
        availablePlatforms={availablePlatforms}
        onRefresh={() => void mutate()}
        isRefreshing={isValidating}
        mounted={mounted}
      >
        <div className="mb-6">
          <h1 className="h1 mb-1">All Contests</h1>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
            Full upcoming directory across {availablePlatforms.length} active platforms.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1 max-w-md">
            <Search
              size={13}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contests…"
              aria-label="Search all contests"
              className="w-full pl-8 pr-3 py-1.5 rounded text-xs font-mono border outline-none focus:border-[var(--accent-primary)]"
              style={{
                background: "var(--bg-raised)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div className="inline-flex items-center gap-1.5" role="group" aria-label="Confidence filter">
            {(["all", "confirmed", "estimated"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setConfidenceFilter(mode)}
                aria-pressed={confidenceFilter === mode}
                className={`chip capitalize ${confidenceFilter === mode ? "active" : ""}`}
              >
                {mode === "estimated" ? "EST. only" : mode}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <PlatformFilters
            selected={selectedPlatforms}
            onChange={setSelectedPlatforms}
            platforms={availablePlatforms}
          />
        </div>

        {isLoading && !data && <SectionSkeleton count={5} />}
        {error && !data && (
          <ErrorState message="Failed to load contests." onRetry={() => void mutate()} />
        )}

        {data && mounted && (
          <div className="flex flex-col gap-10">
            {sections.map((section) => {
              const items = filtered.filter(
                (c) => categorizeContest(c, timezone, effectiveNow) === section
              );
              if (items.length === 0) return null;
              return (
                <ContestSectionComponent
                  key={section}
                  section={section}
                  contests={items}
                  tz={timezone}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={(c) => void scheduleNotification(c)}
                  favoritesSet={favoritesSet}
                  onToggleFavorite={toggleFavorite}
                  mutedSet={mutedSet}
                  onToggleMute={toggleMute}
                  onContestMode={setFocusContest}
                />
              );
            })}

            {filtered.length === 0 && (
              <div className="detail-stat-card text-center py-10">
                <p className="text-sm font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                  No contests match your current filters
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Clear your search query or reset platform chips above.
                </p>
              </div>
            )}
          </div>
        )}
      </AppShell>
    </>
  );
}
