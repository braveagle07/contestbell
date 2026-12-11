"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { Cloud, LogIn, LogOut, ShieldCheck, UploadCloud, User } from "lucide-react";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import { PageHeader } from "@/components/LayoutPrimitives";

export default function ProfilePage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } = useContestData();
  const { notifScheduled, favoritesSet, timezone, notificationLog } = useClientPrefs();
  const auth = useAuth();
  const urlError = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("auth_error"),
    () => null
  );

  const isSignedIn = Boolean(auth.user);
  const displayName =
    auth.profile?.displayName ?? auth.profile?.email?.split("@")[0] ?? "Coder";
  const avatarUrl = auth.profile?.avatarUrl ?? null;

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Profile"
        description="Google account sync status and saved preferences summary."
      />

      {urlError && (
        <div className="setup-banner mb-6" role="alert">
          <p className="text-xs" style={{ color: "var(--text-primary)" }}>
            Google sign-in could not complete: {urlError}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl items-stretch">
        <section className="detail-stat-card flex flex-col justify-between" aria-label="Sign-in status">
          <div>
            <div className="flex items-center gap-3 mb-4">
              {isSignedIn && avatarUrl ? (
                <Image
                  src={avatarUrl}
                  alt={displayName}
                  width={44}
                  height={44}
                  unoptimized
                  className="rounded-full object-cover border"
                  style={{ borderColor: "var(--border-accent)" }}
                />
              ) : (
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
              )}
              <div className="min-w-0">
                <h2
                  className="text-sm font-bold truncate"
                  style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                >
                  {isSignedIn ? displayName : "Signed-out local mode"}
                </h2>
                <p className="text-xs font-mono truncate" style={{ color: "var(--text-muted)" }}>
                  {isSignedIn
                    ? auth.profile?.email ?? "Google account linked"
                    : "Stored only on this device"}
                </p>
              </div>
            </div>

            {isSignedIn ? (
              <p className="text-xs leading-relaxed mb-4" style={{ color: "var(--text-secondary)" }}>
                Signed in with Google. Your reminders, favorites, practiced rounds, and palette preferences
                sync across devices. Only your name, email, and profile photo are saved.
              </p>
            ) : (
              <p className="text-xs leading-relaxed mb-4" style={{ color: "var(--text-secondary)" }}>
                Sign in with Google to sync reminders, favorites, and practiced rounds across devices.
                Only your name, email, and profile photo are saved.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {isSignedIn ? (
              <>
                {auth.pendingImport && (
                  <button
                    type="button"
                    className="btn-primary !text-xs"
                    disabled={auth.importing}
                    onClick={() => void auth.confirmLocalImport(activeContests)}
                  >
                    <UploadCloud size={13} aria-hidden="true" />
                    <span>{auth.importing ? "Importing..." : "Import local data"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost !text-xs"
                  onClick={() => void auth.signOut()}
                >
                  <LogOut size={13} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void auth.signInWithGoogle("/profile")}
                aria-label="Sign in with Google"
              >
                <LogIn size={13} aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </section>

        <section className="detail-stat-card flex flex-col justify-between" aria-label="Workspace storage summary">
          <div>
            <div className="flex items-center gap-2 mb-4">
              {isSignedIn ? (
                <Cloud size={16} style={{ color: "var(--live-text)" }} aria-hidden="true" />
              ) : (
                <ShieldCheck size={16} style={{ color: "var(--live-text)" }} aria-hidden="true" />
              )}
              <span className="detail-stat-label !mb-0">
                {isSignedIn ? "Account Sync Active" : "Local Storage Active"}
              </span>
            </div>

            <ul className="space-y-2.5 text-xs font-mono" style={{ color: "var(--text-secondary)" }}>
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
              <li className="flex justify-between">
                <span style={{ color: "var(--text-muted)" }}>Delivered alerts</span>
                <span>{mounted ? notificationLog.length : 0}</span>
              </li>
            </ul>
          </div>

          <div
            className="mt-4 pt-3 flex items-center justify-between gap-2 flex-wrap"
            style={{ borderTop: "1px solid var(--border)" }}
          >
            <Link href="/settings" className="text-xs font-mono hover:underline" style={{ color: "var(--accent-text)" }}>
              Appearance &amp; palette &rarr;
            </Link>
            <Link href="/reminders" className="text-xs font-mono hover:underline" style={{ color: "var(--accent-text)" }}>
              Manage reminders &rarr;
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
