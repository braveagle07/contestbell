"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";

export default function HistoryPage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <div className="mb-6">
        <h1 className="h1 mb-1">Contest History</h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Review past rounds, upsolving logs, and personal post-contest notes.
        </p>
      </div>

      <div className="detail-stat-card text-center py-14 max-w-xl mx-auto">
        <History
          size={28}
          className="mx-auto mb-3 opacity-60"
          style={{ color: "var(--accent-text)" }}
          aria-hidden="true"
        />
        <h2
          className="text-base font-bold mb-2"
          style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
        >
          No recorded contest reviews yet
        </h2>
        <p
          className="text-xs leading-relaxed mb-5"
          style={{ color: "var(--text-muted)" }}
        >
          ContestBell never fabricates ratings, streaks, or solved counts. Manual contest reviews,
          mistake logs, and upsolving checklists unlock with cloud sync (Run 2) and Focus Mode AFTER-stage
          logging (Run 3).
        </p>
        <div className="flex justify-center gap-3 flex-wrap">
          <Link href="/focus" className="btn-primary">
            Open Focus Mode
          </Link>
          <Link href="/" className="btn-ghost">
            Back to Dashboard
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
