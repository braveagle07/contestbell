"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import { PageHeader } from "@/components/LayoutPrimitives";

export default function HistoryPage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Contest History"
        description="Review past rounds, upsolving logs, and personal post-contest notes."
      />

      <div className="detail-stat-card text-center py-12 max-w-xl mx-auto">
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
          ContestBell never invents ratings or solved counts. Post-contest logs and mistake notes appear
          here once you record them after a round.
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
