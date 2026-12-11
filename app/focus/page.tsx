"use client";

import { useState } from "react";
import { Crosshair } from "lucide-react";
import type { Contest } from "@/app/types";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { formatDisplayTime, formatDuration } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import ContestMode from "@/components/ContestMode";
import { PageHeader } from "@/components/LayoutPrimitives";
import PlatformLogo from "@/components/PlatformLogo";

export default function FocusHubPage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } =
    useContestData();
  const { timezone } = useClientPrefs();
  const [activeFocus, setActiveFocus] = useState<Contest | null>(null);

  const upcomingShort = activeContests.filter((c) => c.kind !== "long").slice(0, 12);

  return (
    <>
      {activeFocus && (
        <ContestMode
          contest={activeFocus}
          tz={timezone}
          onClose={() => setActiveFocus(null)}
        />
      )}

      <AppShell
        availablePlatforms={availablePlatforms}
        onRefresh={() => void mutate()}
        isRefreshing={isValidating}
        mounted={mounted}
      >
        <PageHeader
          title="Focus Mode"
          description="Pick any live or upcoming contest to open a calm countdown workspace with recent practice rounds."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {upcomingShort.map((c) => (
            <div
              key={c.id}
              className="detail-stat-card flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <PlatformLogo platform={c.platform} size={28} />
                <div className="min-w-0">
                  <p
                    className="text-sm font-semibold line-clamp-2"
                    style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                    title={c.name}
                  >
                    {c.name}
                  </p>
                  <p className="text-xs font-mono mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {c.platform} &middot; {formatDisplayTime(c.startMs, timezone)} &middot;{" "}
                    {formatDuration(c.durationSec)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary flex-shrink-0"
                onClick={() => setActiveFocus(c)}
              >
                <Crosshair size={13} aria-hidden="true" />
                <span>Start</span>
              </button>
            </div>
          ))}
        </div>
      </AppShell>
    </>
  );
}
