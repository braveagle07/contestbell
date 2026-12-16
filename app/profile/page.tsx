"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bell,
  ChevronRight,
  Clock,
  Crosshair,
  Globe,
  LogIn,
  LogOut,
  Palette,
  Star,
  Trash2,
  UploadCloud,
  User,
} from "lucide-react";
import { contestToSlug } from "@/lib/contest-slug";
import { getBrowserNotificationPermission } from "@/lib/notifications";
import { detectPushSupport } from "@/lib/push";
import { useAuth } from "@/lib/supabase/auth-context";
import { useClientPrefs, useContestData } from "@/lib/use-contests";
import { getZoneAbbr } from "@/lib/utils";
import AppShell from "@/components/AppShell";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import PlatformLogo from "@/components/PlatformLogo";

function formatMemberSince(iso?: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(ms));
}

function capitalizeWord(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export default function ProfilePage() {
  const { activeContests, availablePlatforms, isValidating, mutate, mounted } = useContestData();
  const {
    notifScheduled,
    favoritesSet,
    prevContestStatuses,
    timezone,
    palette,
    theme,
  } = useClientPrefs();
  const auth = useAuth();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const urlError = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("auth_error"),
    () => null
  );

  const isSignedIn = Boolean(auth.user);
  const displayName =
    auth.profile?.displayName ?? auth.profile?.email?.split("@")[0] ?? "Coder";
  const avatarUrl = auth.profile?.avatarUrl ?? null;
  const memberSince = formatMemberSince(auth.user?.created_at ?? null);

  const practicedCount = useMemo(
    () => Object.values(prevContestStatuses).filter((s) => s.practiced).length,
    [prevContestStatuses]
  );

  const browserPerm = mounted ? getBrowserNotificationPermission() : "default";
  const pushSupport = useMemo(
    () => (mounted ? detectPushSupport() : { vapidConfigured: false }),
    [mounted]
  );
  const notificationSummary = useMemo(() => {
    if (!isSignedIn) {
      return "Sign in with Google to get reminders";
    }
    const permText =
      browserPerm === "granted"
        ? "Allowed"
        : browserPerm === "denied"
          ? "Blocked in browser"
          : browserPerm === "unsupported"
            ? "Browser unsupported"
            : "Not enabled yet";
    const pushText = pushSupport.vapidConfigured
      ? "Background push available"
      : "In-tab only";
    return `${permText} · ${pushText}`;
  }, [isSignedIn, browserPerm, pushSupport.vapidConfigured]);

  const recentActivity = useMemo(() => {
    if (!mounted) return [];
    const contestMap = new Map(activeContests.map((c) => [c.id, c]));
    const items: {
      key: string;
      contestId: string;
      name: string;
      platform: string;
      kind: "Reminder" | "Starred";
      href: string;
    }[] = [];

    for (const id of notifScheduled) {
      const c = contestMap.get(id);
      const cloudRem = auth.cloudReminders.find((r) => r.contestId === id);
      const name = c?.name ?? cloudRem?.contestName ?? id;
      const platform = c?.platform ?? cloudRem?.platform ?? "Contest";
      items.push({
        key: `rem-${id}`,
        contestId: id,
        name,
        platform,
        kind: "Reminder",
        href: c ? `/contests/${contestToSlug(c)}` : "/reminders",
      });
    }

    for (const id of favoritesSet) {
      const c = contestMap.get(id);
      if (!c) continue;
      items.push({
        key: `fav-${id}`,
        contestId: id,
        name: c.name,
        platform: c.platform,
        kind: "Starred",
        href: `/contests/${contestToSlug(c)}`,
      });
    }

    return items.slice(0, 6);
  }, [mounted, activeContests, notifScheduled, favoritesSet, auth.cloudReminders]);

  const handleDeleteAccountData = async () => {
    setDeleting(true);
    setDeleteFeedback(null);
    const res = await auth.deleteAccountData();
    setDeleting(false);
    setConfirmingDelete(false);
    if (res.ok) {
      setDeleteFeedback({
        ok: true,
        text: "Your account data has been deleted and you have been signed out.",
      });
    } else {
      setDeleteFeedback({
        ok: false,
        text: res.error ?? "Could not delete your account data right now. Please try again.",
      });
    }
  };

  const summaryRows = [
    {
      label: "Starred contests",
      value: `${mounted ? favoritesSet.size : 0}`,
      href: "/favorites",
      icon: Star,
    },
    {
      label: "Active reminders",
      value: `${mounted ? notifScheduled.size : 0}`,
      href: "/reminders",
      icon: Bell,
    },
    {
      label: "Practiced rounds",
      value: `${mounted ? practicedCount : 0}`,
      href: "/focus",
      icon: Crosshair,
    },
    {
      label: "Palette & theme",
      value: mounted ? `${capitalizeWord(palette)} · ${capitalizeWord(theme)}` : "Copper · Dark",
      href: "/settings",
      icon: Palette,
    },
    {
      label: "Timezone",
      value: mounted ? `${timezone} (${getZoneAbbr(timezone)})` : "Asia/Kolkata (IST)",
      href: "/settings",
      icon: Globe,
    },
    {
      label: "Notifications",
      value: notificationSummary,
      href: "/reminders",
      icon: Clock,
    },
  ];

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Profile"
        description={
          isSignedIn
            ? "Your Google account and synced ContestBell workspace."
            : "Manage your workspace preferences or sign in with Google to sync across devices."
        }
      />

      {urlError && (
        <div className="setup-banner mb-6 max-w-4xl" role="alert">
          <p className="text-sm" style={{ color: "var(--text-primary)" }}>
            Google sign-in could not complete: {urlError}
          </p>
        </div>
      )}

      <div className="max-w-4xl space-y-8">
        {/* Account Header Card */}
        <section
          className="detail-stat-card"
          aria-label="Sign-in status"
          data-auth-configured={auth.configured ? "true" : "false"}
        >
          {isSignedIn ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {avatarUrl ? (
                  <Image
                    src={avatarUrl}
                    alt={displayName}
                    width={52}
                    height={52}
                    unoptimized
                    className="rounded-full object-cover border flex-shrink-0"
                    style={{ borderColor: "var(--border-accent)" }}
                  />
                ) : (
                  <div
                    className="w-13 h-13 rounded-full flex items-center justify-center border flex-shrink-0"
                    style={{
                      background: "var(--accent-glow)",
                      borderColor: "var(--border-accent)",
                      color: "var(--accent-text)",
                    }}
                  >
                    <User size={22} aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0">
                  <h2
                    className="text-lg font-bold truncate"
                    style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                  >
                    {displayName}
                  </h2>
                  {auth.profile?.email && (
                    <p className="text-sm truncate" style={{ color: "var(--text-secondary)" }}>
                      {auth.profile.email}
                    </p>
                  )}
                  <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                    {memberSince ? `Member since ${memberSince} · ` : ""}
                    Only your name, email, and profile photo are saved.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                {auth.pendingImport && (
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    disabled={auth.importing}
                    onClick={() => void auth.confirmLocalImport(activeContests)}
                  >
                    <UploadCloud size={14} aria-hidden="true" />
                    <span>{auth.importing ? "Importing..." : "Import local data"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost text-xs"
                  onClick={() => void auth.signOut()}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-xl">
                <h2
                  className="text-base font-bold"
                  style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                >
                  Sign in with Google
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Keep your starred contests, scheduled reminders, practiced practice rounds, and
                  theme settings synced across every browser and device. You can also keep using
                  ContestBell signed out with local browser storage.
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Only your name, email, and profile photo are saved.
                </p>
              </div>

              <button
                type="button"
                className="btn-primary flex-shrink-0"
                onClick={() => void auth.signInWithGoogle("/profile")}
                aria-label="Sign in with Google"
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}
        </section>

        {/* Compact Settings & Workspace Summary Grid */}
        <Section
          title="Workspace Summary"
          subtitle="Jump straight to where each preference or saved list is managed."
          ariaLabel="Workspace storage summary"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch" data-testid="profile-summary-grid">
            {summaryRows.map((row) => {
              const Icon = row.icon;
              return (
                <Link
                  key={row.label}
                  href={row.href}
                  className="detail-stat-card h-full flex items-center justify-between gap-3 hover:border-[var(--border-hover)] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0"
                      style={{
                        background: "var(--bg-overlay)",
                        color: "var(--accent-text)",
                      }}
                    >
                      <Icon size={15} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                        {row.label}
                      </p>
                      <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                        {row.value}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    size={15}
                    className="flex-shrink-0"
                    style={{ color: "var(--text-muted)" }}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </Section>

        {/* Recent Activity (Real data only) */}
        <Section
          title="Your recent activity"
          subtitle="Latest starred contests and scheduled reminders."
          ariaLabel="Your recent activity"
        >
          {recentActivity.length === 0 ? (
            <div className="detail-stat-card text-center py-8 px-6">
              <p className="text-sm font-medium mb-1" style={{ color: "var(--text-primary)" }}>
                Star a contest or set a reminder to see it here
              </p>
              <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
                Your upcoming reminders and favorite contests show up here once added.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <Link href="/contests" className="btn-primary text-xs">
                  Browse contests
                </Link>
                <Link href="/reminders" className="btn-ghost text-xs">
                  My reminders
                </Link>
              </div>
            </div>
          ) : (
            <div className="detail-stat-card !p-0 divide-y" style={{ borderColor: "var(--border)" }}>
              {recentActivity.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-overlay)] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlatformLogo platform={item.platform} size={28} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: "var(--text-primary)" }}>
                        {item.name}
                      </p>
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                        {item.platform}
                      </p>
                    </div>
                  </div>
                  <span
                    className="text-xs font-medium px-2 py-0.5 rounded border flex-shrink-0"
                    style={{
                      borderColor: "var(--border)",
                      color: item.kind === "Reminder" ? "var(--accent-text)" : "var(--text-amber)",
                      background: "var(--bg-overlay)",
                    }}
                  >
                    {item.kind}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Section>

        {/* Danger Zone */}
        <Section
          title="Danger zone"
          subtitle="Permanently delete saved cloud account data."
          ariaLabel="Danger zone"
        >
          <div
            className="detail-stat-card flex flex-col gap-4"
            style={{ borderColor: "var(--danger-text, #E5646B)" }}
          >
            {deleteFeedback && (
              <p
                role="status"
                className="text-sm font-medium"
                style={{ color: deleteFeedback.ok ? "var(--live-text)" : "var(--danger-text, #E5646B)" }}
              >
                {deleteFeedback.text}
              </p>
            )}

            {isSignedIn ? (
              <>
                <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Deleting your account data permanently removes your saved profile, scheduled
                  reminders, starred favorites, notification logs, push subscriptions, practiced round
                  markers, and any saved notes or reviews, then signs you out.
                </p>

                {!confirmingDelete ? (
                  <div>
                    <button
                      type="button"
                      className="btn-ghost text-xs"
                      style={{
                        color: "var(--danger-text, #E5646B)",
                        borderColor: "var(--danger-text, #E5646B)",
                      }}
                      onClick={() => {
                        setDeleteFeedback(null);
                        setConfirmingDelete(true);
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      <span>Delete my account data</span>
                    </button>
                  </div>
                ) : (
                  <div
                    className="p-3 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{
                      borderColor: "var(--danger-text, #E5646B)",
                      background: "var(--bg-overlay)",
                    }}
                  >
                    <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                      Permanently delete all saved account data and sign out? This cannot be undone.
                    </p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        className="btn-primary text-xs"
                        style={{ background: "#B3262E", color: "#FFFFFF" }}
                        disabled={deleting}
                        onClick={() => void handleDeleteAccountData()}
                      >
                        {deleting ? "Deleting..." : "Confirm delete"}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost text-xs"
                        disabled={deleting}
                        onClick={() => setConfirmingDelete(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                You are signed out. Nothing is stored in the cloud right now — sign in above if you
                want to manage or delete cloud account data, or clear site storage in your browser
                settings to wipe local preferences.
              </p>
            )}

            <div className="flex flex-wrap gap-4 text-xs pt-1">
              <Link href="/privacy" className="underline" style={{ color: "var(--accent-text)" }}>
                Privacy Policy
              </Link>
              <Link href="/terms" className="underline" style={{ color: "var(--accent-text)" }}>
                Terms of Service
              </Link>
            </div>
          </div>
        </Section>
      </div>
    </AppShell>
  );
}
