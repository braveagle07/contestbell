"use client";

import Link from "next/link";
import { LogIn, ShieldCheck, User } from "lucide-react";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";

export default function ProfilePage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();
  const { notifScheduled, favoritesSet, timezone } = useClientPrefs();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <div className="mb-6">
        <h1 className="h1 mb-1">Profile</h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Account status and local browser storage summary.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl">
        <section className="detail-stat-card" aria-label="Sign-in status">
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center border"
              style={{
                background: "var(--accent-glow)",
                borderColor: "var(--border-accent)",
                color: "var(--accent-text)",
              }}
            >
              <User size={20} aria-hidden="true" />
            </div>
            <div>
              <h2
                className="text-sm font-bold"
                style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
              >
                Signed-out local mode
              </h2>
              <p className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
                Stored only in this browser
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed mb-4" style={{ color: "var(--text-secondary)" }}>
            Google Sign-In via Supabase Auth (with optional local-to-cloud import and push notifications)
            is scheduled for Run 2. Until then, your favorites, filters, and reminders stay private on this device.
          </p>

          <button
            type="button"
            disabled
            className="btn-ghost opacity-70 cursor-not-allowed"
            aria-label="Sign in with Google coming soon in Run 2"
          >
            <LogIn size={13} aria-hidden="true" />
            <span>Sign in with Google (Coming in Run 2)</span>
          </button>
        </section>

        <section className="detail-stat-card" aria-label="Local workspace summary">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck size={16} style={{ color: "var(--live-text)" }} aria-hidden="true" />
            <span className="detail-stat-label !mb-0">Local Preferences Active</span>
          </div>

          <ul className="space-y-2 text-xs font-mono" style={{ color: "var(--text-secondary)" }}>
            <li className="flex justify-between">
              <span style={{ color: "var(--text-muted)" }}>Timezone</span>
              <span>{mounted ? timezone : "Asia/Kolkata"}</span>
            </li>
            <li className="flex justify-between">
              <span style={{ color: "var(--text-muted)" }}>Starred favorites</span>
              <span>{mounted ? favoritesSet.size : 0}</span>
            </li>
            <li className="flex justify-between">
              <span style={{ color: "var(--text-muted)" }}>Scheduled reminders</span>
              <span>{mounted ? notifScheduled.size : 0}</span>
            </li>
          </ul>

          <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
            <Link href="/settings" className="text-xs font-mono hover:underline" style={{ color: "var(--accent-text)" }}>
              Customize palette, theme &amp; timezone &rarr;
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
