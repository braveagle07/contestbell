import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import type { Contest } from "@/app/types";
import ContestDetailClient from "@/components/ContestDetailClient";
import { findClashingContests, findContestBySlug } from "@/lib/contest-slug";
import { getContestsSnapshot } from "@/lib/contest-service";
import { formatDisplayTime, formatDuration } from "@/lib/utils";

interface ContestPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ContestPageProps): Promise<Metadata> {
  await connection();
  const { slug } = await params;

  try {
    const snapshot = await Promise.race([
      getContestsSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    const contest = snapshot ? findContestBySlug(snapshot.contests, slug) : null;
    if (!contest) {
      return {
        title: "Contest Details — ContestBell",
        description: "Live countdown, timezone conversion, and calendar export on ContestBell.",
      };
    }

    const startIst = formatDisplayTime(contest.startMs, "Asia/Kolkata");
    const dur = formatDuration(contest.durationSec);
    return {
      title: `${contest.name} (${contest.platform}) — ContestBell`,
      description: `${contest.platform} · Starts ${startIst} · Duration ${dur}. Track live countdowns and schedule clashes on ContestBell.`,
      openGraph: {
        title: `${contest.name} — ContestBell`,
        description: `${contest.platform} · Starts ${startIst} · Duration ${dur}`,
      },
    };
  } catch {
    return {
      title: "Contest Details — ContestBell",
      description: "Competitive programming contest countdowns and schedule tracker.",
    };
  }
}

async function ContestDetailLoader({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  let initialContest: Contest | null = null;
  let initialClashes: Contest[] = [];

  try {
    const snapshot = await Promise.race([
      getContestsSnapshot(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    const match = snapshot ? findContestBySlug(snapshot.contests, slug) : null;
    if (match && snapshot) {
      initialContest = match;
      initialClashes = findClashingContests(match, snapshot.contests);
    }
  } catch {
    // Client SWR still resolves mocked/cached data cleanly
  }

  return (
    <ContestDetailClient
      slug={slug}
      initialContest={initialContest}
      initialClashes={initialClashes}
    />
  );
}

function ContestPageShell() {
  return (
    <div
      className="container safe-x"
      style={{ paddingTop: 40, paddingBottom: 64, maxWidth: 880 }}
      aria-hidden="true"
    >
      <div className="hero-card" style={{ minHeight: 240 }}>
        <div className="skeleton" style={{ width: 140, height: 14, marginBottom: 16 }} />
        <div className="skeleton" style={{ width: "68%", height: 32, marginBottom: 24 }} />
        <div className="skeleton" style={{ width: 180, height: 42 }} />
      </div>
    </div>
  );
}

export default function ContestPage({ params }: ContestPageProps) {
  return (
    <Suspense fallback={<ContestPageShell />}>
      <ContestDetailLoader params={params} />
    </Suspense>
  );
}
