"use client";

import Link from "next/link";
import AppShell from "@/components/AppShell";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import { useContestData } from "@/lib/use-contests";

export default function PrivacyPage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Privacy Policy"
        description="Last updated: December 15, 2026"
      />

      <div className="max-w-3xl space-y-8">
        <Section
          title="1. Overview"
          ariaLabel="Privacy overview"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              ContestBell helps you track competitive programming contests without requiring an account.
              You can browse contest schedules, countdowns, and calendar exports completely signed out.
            </p>
            <p>
              We do not sell your personal information, show third-party ads, or use third-party
              analytics or advertising tracking cookies.
            </p>
          </div>
        </Section>

        <Section
          title="2. Signed-Out Local Mode"
          ariaLabel="Signed-out local mode"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              When you use ContestBell without signing in, your selected timezone, theme, color palette,
              starred favorites, reminder preferences, and practiced round markers are saved only in your
              browser&apos;s local storage on your device. This local data is not sent to our servers.
            </p>
          </div>
        </Section>

        <Section
          title="3. Optional Google Sign-In & Account Storage"
          ariaLabel="Optional Google sign-in and account storage"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              If you choose to sign in with Google (powered by Supabase), we request only your basic
              profile and email (<span className="font-mono text-xs">openid</span>,{" "}
              <span className="font-mono text-xs">email</span>, and{" "}
              <span className="font-mono text-xs">profile</span>) so we can identify your account and
              sync your workspace across devices. We store:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Basic account details: user ID, display name, email address, and profile avatar URL.</li>
              <li>Your preferences: timezone, color palette, light/dark theme, sound alert setting, and default reminder lead times.</li>
              <li>Your contest workspace: scheduled reminders, starred favorites, preferred platforms, practiced or saved practice rounds, and notification delivery logs.</li>
              <li>Optional device notification subscriptions (only if you turn on browser push alerts) and personal notes or contest reviews if saved to your account.</li>
            </ul>
            <p>
              When you sign in, essential session cookies are stored in your browser strictly to keep you
              authenticated. We do not use cookies for advertising or cross-site tracking.
            </p>
          </div>
        </Section>

        <Section
          title="4. Public Contest Data"
          ariaLabel="Public contest data"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              Upcoming and recent contest schedules, titles, durations, and direct contest links are
              fetched on our server from public competitive programming sources. Your personal account
              details are never shared with those external contest platforms.
            </p>
          </div>
        </Section>

        <Section
          title="5. Deleting Your Account Data"
          ariaLabel="Deleting your account data"
        >
          <div className="detail-stat-card space-y-3 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            <p>
              You can permanently delete all account data stored in ContestBell at any time:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                While signed in, go to{" "}
                <Link href="/profile" className="underline" style={{ color: "var(--accent-text)" }}>
                  Profile
                </Link>{" "}
                and click <strong>Delete my account data</strong>. This removes your saved profile,
                reminders, favorites, practiced round statuses, notification logs, push subscriptions,
                and any stored notes or reviews, then signs you out.
              </li>
              <li>
                To clear signed-out local data on your device, clear site data / local storage in your
                browser settings.
              </li>
            </ul>
            <p>
              For privacy questions or manual deletion assistance, reach out anytime. Contact:{" "}
              <a
                href="mailto:thedevasanth@gmail.com"
                className="underline font-mono text-xs"
                style={{ color: "var(--text-primary)" }}
              >
                thedevasanth@gmail.com
              </a>
            </p>
          </div>
        </Section>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/terms" className="btn-ghost text-xs">
            Terms of Service
          </Link>
          <Link href="/about" className="btn-ghost text-xs">
            About &amp; data sources
          </Link>
          <Link href="/profile" className="btn-primary text-xs">
            Manage account data
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
