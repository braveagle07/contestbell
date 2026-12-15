"use client";

import Link from "next/link";
import AppShell from "@/components/AppShell";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import { useContestData } from "@/lib/use-contests";

export default function TermsPage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Terms of Service"
        description="Last updated: December 15, 2026"
      />

      <div className="max-w-3xl space-y-8">
        <Section
          title="1. Using ContestBell"
          ariaLabel="Using ContestBell"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              ContestBell is a free scheduling, countdown, and focus workspace for competitive
              programmers. By using the site, you agree to use it only for lawful, personal, or
              educational purposes and not to abuse, overload, or disrupt its endpoints.
            </p>
          </div>
        </Section>

        <Section
          title="2. Contest Schedules & Third-Party Platforms"
          ariaLabel="Contest schedules and third-party platforms"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              ContestBell is independent and is not affiliated with, endorsed by, or sponsored by
              Codeforces, CodeChef, LeetCode, AtCoder, HackerRank, HackerEarth, TopCoder, or
              GeeksforGeeks. All platform names and logos belong to their respective owners.
            </p>
            <p>
              Schedule listings come from public contest feeds and may change or be delayed. Contests
              marked <strong>EST.</strong> use predicted recurring times when an official listing is
              not yet published. Always double-check official contest times, durations, and eligibility
              rules on the host platform before competing.
            </p>
          </div>
        </Section>

        <Section
          title="3. Optional Accounts & Reminders"
          ariaLabel="Optional accounts and reminders"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              Accounts created through Google sign-in are optional and intended to sync your reminders,
              favorites, and preferences across devices. Browser notifications and exported calendar
              files are convenience tools provided without guarantee of delivery, as browser tabs,
              device battery settings, or network state can affect alert timing.
            </p>
            <p>
              How your data is handled and how to delete your account data are described in our{" "}
              <Link href="/privacy" className="underline" style={{ color: "var(--accent-text)" }}>
                Privacy Policy
              </Link>
              .
            </p>
          </div>
        </Section>

        <Section
          title="4. Availability & No Warranty"
          ariaLabel="Availability and warranty"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              ContestBell is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis
              without warranties of any kind. We may update or discontinue features, schedules, or
              integrations at any time, and we are not liable for missed contests or schedule changes.
            </p>
            <p>
              Questions about these terms can be sent to:{" "}
              <a
                href="mailto:your-address@gmail.com"
                className="underline font-mono text-xs"
                style={{ color: "var(--text-primary)" }}
              >
                your-address@gmail.com
              </a>
              .
            </p>
          </div>
        </Section>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/privacy" className="btn-ghost text-xs">
            Privacy Policy
          </Link>
          <Link href="/about" className="btn-ghost text-xs">
            About &amp; data sources
          </Link>
          <Link href="/" className="btn-primary text-xs">
            Back to Dashboard
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
