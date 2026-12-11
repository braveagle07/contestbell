"use client";

import { useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import type { Contest } from "@/app/types";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import { MobileCard, TimetableRow } from "@/components/ContestCard";
import ContestMode from "@/components/ContestMode";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import PlatformFilters from "@/components/PlatformFilters";

export default function FavoritesPage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } =
    useContestData();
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

  const [focusContest, setFocusContest] = useState<Contest | null>(null);

  const starredContests = activeContests.filter((c) => favoritesSet.has(c.id));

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
        <PageHeader
          title="Favorites"
          description="Star contests from any list to keep them pinned here."
        />

        <Section ariaLabel="Preferred platforms filter">
          <div className="detail-stat-card">
            <span className="detail-stat-label mb-2">Active platform filter</span>
            <PlatformFilters
              selected={selectedPlatforms}
              onChange={setSelectedPlatforms}
              platforms={availablePlatforms}
            />
          </div>
        </Section>

        {!mounted ? null : starredContests.length === 0 ? (
          <div className="detail-stat-card text-center py-12">
            <Star size={24} className="mx-auto mb-3 opacity-60" style={{ color: "var(--brand-amber)" }} />
            <p className="text-sm font-semibold mb-1" style={{ color: "var(--text-primary)" }}>
              No starred contests yet
            </p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Click the star button on any contest row to save it to your Favorites list.
            </p>
            <Link href="/contests" className="btn-primary">
              Browse contests
            </Link>
          </div>
        ) : (
          <div>
            <div className="timetable-view" role="table" aria-label="Favorite contests">
              {starredContests.map((c) => (
                <TimetableRow
                  key={c.id}
                  contest={c}
                  tz={timezone}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={(item) => void scheduleNotification(item)}
                  isFavorite={true}
                  onToggleFavorite={toggleFavorite}
                  isMuted={mutedSet.has(c.id)}
                  onToggleMute={toggleMute}
                  onContestMode={setFocusContest}
                />
              ))}
            </div>

            <div className="mobile-view space-y-2.5">
              {starredContests.map((c) => (
                <MobileCard
                  key={c.id}
                  contest={c}
                  tz={timezone}
                  notifScheduled={notifScheduled}
                  onScheduleNotif={(item) => void scheduleNotification(item)}
                  isFavorite={true}
                  onToggleFavorite={toggleFavorite}
                  isMuted={mutedSet.has(c.id)}
                  onToggleMute={toggleMute}
                  onContestMode={setFocusContest}
                />
              ))}
            </div>
          </div>
        )}
      </AppShell>
    </>
  );
}
