"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  Crosshair,
  History,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Star,
  Sun,
  UploadCloud,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ALL_PLATFORMS } from "@/lib/platforms";
import { useAuth } from "@/lib/supabase/auth-context";
import { applyThemeWithTransition, useClientPrefs } from "@/lib/use-contests";
import { getZoneAbbr } from "@/lib/utils";
import BrandLogo from "./BrandLogo";
import BackgroundAlertsPrompt from "./BackgroundAlertsPrompt";
import CommandPalette from "./CommandPalette";
import NotificationBellDropdown from "./NotificationBellDropdown";
import TzPicker from "./TzPicker";

interface AppShellProps {
  children: ReactNode;
  strikeSeq?: number;
  onBellStrike?: () => void;
  liveCount?: number;
  availablePlatforms?: string[];
  onRefresh?: () => void;
  isRefreshing?: boolean;
  mounted?: boolean;
}

const SIDEBAR_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contests", label: "All Contests", icon: ListChecks },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/reminders", label: "My Reminders", icon: Bell },
  { href: "/favorites", label: "Favorites", icon: Star },
  { href: "/history", label: "History", icon: History },
  { href: "/focus", label: "Focus Mode", icon: Crosshair },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export default function AppShell({
  children,
  strikeSeq = 0,
  onBellStrike,
  liveCount = 0,
  availablePlatforms = ALL_PLATFORMS,
  onRefresh,
  isRefreshing = false,
  mounted = true,
}: AppShellProps) {
  const pathname = usePathname() || "/";
  const [cmdOpen, setCmdOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const auth = useAuth();

  const {
    timezone,
    setTimezone,
    theme,
    selectedPlatforms,
    setSelectedPlatforms,
    notifScheduled,
    favoritesSet,
    soundOn,
    toggleSound,
  } = useClientPrefs();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setMobileMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isNavActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const zoneLabel = mounted ? getZoneAbbr(timezone) : "IST";
  const displayName =
    auth.profile?.displayName ?? auth.profile?.email?.split("@")[0] ?? "Account";
  const avatarUrl = auth.profile?.avatarUrl ?? null;

  return (
    <div className="app-shell">
      <CommandPalette
        isOpen={cmdOpen}
        onClose={() => setCmdOpen(false)}
        selectedPlatforms={selectedPlatforms}
        onSelectPlatform={setSelectedPlatforms}
        platforms={availablePlatforms.length > 0 ? availablePlatforms : ALL_PLATFORMS}
      />

      {/* Desktop Left Sidebar */}
      <aside className="app-sidebar" aria-label="Primary sidebar">
        <header className="mb-5 px-1 pt-0.5">
          <Link href="/" className="bell-logo flex-shrink-0" aria-label="ContestBell — home">
            <BrandLogo variant="header" strikeSeq={strikeSeq} />
          </Link>
        </header>

        <nav className="flex-1 flex flex-col gap-1 overflow-y-auto" aria-label="Main navigation">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            const badgeCount =
              item.href === "/reminders"
                ? notifScheduled.size
                : item.href === "/favorites"
                ? favoritesSet.size
                : 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className={`sidebar-nav-link ${active ? "active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={15} aria-hidden="true" />
                <span className="truncate flex-1">{item.label}</span>
                {mounted && badgeCount > 0 && (
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded-full"
                    style={{
                      background: "var(--accent-glow)",
                      color: "var(--accent-text)",
                    }}
                  >
                    {badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Bottom Controls: Theme switch + /about */}
        <div
          className="mt-4 pt-3 flex flex-col gap-2"
          style={{ borderTop: "1px solid var(--border)" }}
        >
          <button
            type="button"
            className="sidebar-nav-link w-full justify-between"
            onClick={(e) =>
              applyThemeWithTransition(theme === "dark" ? "light" : "dark", e.clientX, e.clientY)
            }
          >
            <span className="inline-flex items-center gap-2">
              {theme === "dark" ? (
                <Sun size={14} aria-hidden="true" />
              ) : (
                <Moon size={14} aria-hidden="true" />
              )}
              <span>{theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}</span>
            </span>
          </button>

          <Link
            href="/about"
            prefetch={false}
            className="text-[11px] font-mono px-2.5 py-1 hover:underline"
            style={{ color: "var(--text-muted)" }}
          >
            About &amp; data sources
          </Link>
        </div>
      </aside>

      {/* Main Column: Top Bar + Page Body + Footer */}
      <div className="app-main-col">
        <header className="site-header" role="banner">
          <div className="container flex items-center gap-1.5 sm:gap-3 safe-x !px-3 sm:!px-4" style={{ height: 56 }}>
            {/* Mobile-only brand mark (desktop renders BrandLogo inside sidebar header) */}
            <Link
              href="/"
              className="bell-logo flex-shrink-0 lg:hidden"
              aria-label="ContestBell — home"
            >
              <BrandLogo variant="header" strikeSeq={strikeSeq} />
            </Link>

            {/* Top Search / Command Palette Trigger (desktop >=1024px) */}
            <button
              type="button"
              className="btn-ghost hidden lg:inline-flex items-center gap-2 min-w-[220px] xl:min-w-[260px] flex-1 max-w-[280px] justify-between"
              onClick={() => setCmdOpen(true)}
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Search size={13} className="flex-shrink-0" aria-hidden="true" />
                <span className="truncate">Search contests, platforms…</span>
              </span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap flex-shrink-0"
                style={{
                  background: "var(--bg-overlay)",
                  color: "var(--text-muted)",
                  border: "1px solid var(--border)",
                }}
              >
                Ctrl K
              </span>
            </button>

            <button
              type="button"
              className="btn-icon lg:hidden flex-shrink-0"
              onClick={() => setCmdOpen(true)}
              aria-label="Search contests and commands"
              title="Search (Ctrl K)"
            >
              <Search size={14} />
            </button>

            {liveCount > 0 && mounted && (
              <span
                role="status"
                className="status-pill ok hidden xl:inline-flex flex-shrink-0"
                aria-live="polite"
                aria-label={`${liveCount} contest${liveCount > 1 ? "s" : ""} live now`}
              >
                <span className="live-dot" style={{ width: 6, height: 6 }} aria-hidden="true" />
                {liveCount} live
              </span>
            )}

            <div style={{ flex: 1, minWidth: 4 }} />

            <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
              {mounted && <TzPicker value={timezone} onChange={setTimezone} />}

              <button
                type="button"
                className="btn-icon hidden sm:inline-flex"
                onClick={toggleSound}
                aria-label={soundOn ? "Mute sound alerts" : "Enable sound alerts"}
                title={soundOn ? "Sound on" : "Sound off"}
              >
                {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>

              <NotificationBellDropdown onBellStrike={onBellStrike} />

              {onRefresh && (
                <button
                  type="button"
                  className="btn-icon hidden sm:inline-flex"
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  aria-label="Refresh contests"
                  title="Refresh"
                >
                  <RefreshCw
                    size={14}
                    aria-hidden="true"
                    style={{ animation: isRefreshing ? "spin 1s linear infinite" : "none" }}
                  />
                </button>
              )}

              {/* Theme toggle visible cleanly on mobile where sidebar is collapsed */}
              <button
                type="button"
                className="theme-toggle lg:hidden"
                onClick={(e) =>
                  applyThemeWithTransition(
                    theme === "dark" ? "light" : "dark",
                    e.clientX,
                    e.clientY
                  )
                }
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              >
                {theme === "dark" ? (
                  <Sun size={14} aria-hidden="true" />
                ) : (
                  <Moon size={14} aria-hidden="true" />
                )}
              </button>

              {/* Auth status chip — signed out triggers Google OAuth; signed in shows Google avatar + Sign out */}
              {auth.user ? (
                <div className="hidden sm:inline-flex items-center gap-1.5">
                  <Link
                    href="/profile"
                    prefetch={false}
                    className="btn-ghost !text-xs !px-2.5"
                    aria-label={`Profile for ${displayName}`}
                  >
                    {avatarUrl ? (
                      <Image
                        src={avatarUrl}
                        alt={displayName}
                        width={18}
                        height={18}
                        unoptimized
                        className="rounded-full object-cover"
                      />
                    ) : (
                      <User size={13} aria-hidden="true" />
                    )}
                    <span className="max-w-[110px] truncate">{displayName}</span>
                  </Link>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => void auth.signOut()}
                    aria-label="Sign out"
                    title="Sign out"
                  >
                    <LogOut size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-ghost !text-xs hidden sm:inline-flex whitespace-nowrap flex-shrink-0"
                  onClick={() => void auth.signInWithGoogle(pathname)}
                  aria-label="Sign in with Google"
                >
                  <LogIn size={13} aria-hidden="true" />
                  <span>Sign in with Google</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="container safe-x flex-1 relative z-10" style={{ paddingTop: 28, paddingBottom: 48 }}>
          {/* Auth Error Notice (honest failure report) */}
          {auth.authError && (
            <div
              className="setup-banner flex items-center justify-between gap-3 mb-5"
              role="alert"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle size={15} style={{ color: "var(--brand-amber)", flexShrink: 0 }} />
                <p className="text-xs" style={{ color: "var(--text-primary)" }}>
                  {auth.authError}
                </p>
              </div>
              <button
                type="button"
                className="btn-icon !w-7 !h-7 flex-shrink-0"
                onClick={auth.clearAuthError}
                aria-label="Dismiss auth error"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* First Sign-In One-Confirm Local Import Prompt (zero duplicates) */}
          {auth.user && auth.pendingImport && (
            <section
              className="setup-banner flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6"
              aria-label="Import local browser data"
            >
              <div className="flex items-start gap-2.5">
                <UploadCloud
                  size={16}
                  className="mt-0.5 flex-shrink-0"
                  style={{ color: "var(--accent-text)" }}
                  aria-hidden="true"
                />
                <div>
                  <p
                    className="text-sm font-semibold"
                    style={{ fontFamily: "var(--font-heading)", color: "var(--text-primary)" }}
                  >
                    Import local workspace into your Google account?
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    Found {auth.pendingImport.reminderIds.length} reminder(s),{" "}
                    {auth.pendingImport.favoriteContestIds.length} starred contest(s), and{" "}
                    {auth.pendingImport.favoritePlatforms.length} preferred platform(s) in this browser.
                    Confirmed items merge once with zero duplicates.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  className="btn-primary !text-xs"
                  disabled={auth.importing}
                  onClick={() => void auth.confirmLocalImport()}
                >
                  <span>{auth.importing ? "Importing..." : "Import local data"}</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost !text-xs"
                  disabled={auth.importing}
                  onClick={() => void auth.dismissLocalImport()}
                >
                  <span>Skip</span>
                </button>
              </div>
            </section>
          )}

          {children}
        </main>

        <footer
          className="border-hairline-t safe-x"
          style={{ padding: "20px 0 max(20px, env(safe-area-inset-bottom))" }}
          role="contentinfo"
        >
          <div className="container flex flex-col sm:flex-row items-center justify-between gap-3">
            <Link href="/" aria-label="ContestBell">
              <BrandLogo variant="footer" />
            </Link>
            <p
              className="text-xs text-center"
              style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
            >
              All times shown in{" "}
              <span style={{ color: "var(--text-amber)" }}>{zoneLabel}</span>
            </p>
            <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1" aria-label="Footer links">
              <Link
                href="/about"
                prefetch={false}
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                About &amp; data sources
              </Link>
              <Link
                href="/privacy"
                prefetch={false}
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                prefetch={false}
                style={{
                  color: "var(--text-muted)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.7rem",
                  textDecoration: "underline",
                }}
              >
                Terms
              </Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* First-reminder background alerts opt-in modal (signed-in only) */}
      <BackgroundAlertsPrompt mode="modal" />

      {/* Mobile Bottom Navigation Drawer + Bar (< 1024px) */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          style={{ background: "rgba(0,0,0,0.5)" }}
          onClick={() => setMobileMoreOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="More navigation links"
        >
          <div
            className="p-4 rounded-t-xl border-t"
            style={{
              background: "var(--bg-raised)",
              borderColor: "var(--border-hover)",
              paddingBottom: "max(16px, env(safe-area-inset-bottom))",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-heading text-sm font-bold">More pages</span>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Close navigation menu"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {SIDEBAR_ITEMS.slice(4).map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMoreOpen(false)}
                    className={`sidebar-nav-link ${isNavActive(item.href) ? "active" : ""}`}
                    style={{ border: "1px solid var(--border)" }}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            {auth.user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  void auth.signOut();
                }}
                className="btn-ghost w-full justify-center text-xs mb-2"
              >
                <LogOut size={13} aria-hidden="true" />
                <span>Sign out ({displayName})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  void auth.signInWithGoogle(pathname);
                }}
                className="btn-primary w-full justify-center text-xs mb-2"
              >
                <LogIn size={13} aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              <Link
                href="/about"
                onClick={() => setMobileMoreOpen(false)}
                className="btn-ghost w-full justify-center text-xs"
              >
                About
              </Link>
              <Link
                href="/privacy"
                onClick={() => setMobileMoreOpen(false)}
                className="btn-ghost w-full justify-center text-xs"
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                onClick={() => setMobileMoreOpen(false)}
                className="btn-ghost w-full justify-center text-xs"
              >
                Terms
              </Link>
            </div>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <Link
          href="/"
          prefetch={false}
          className={`mobile-bottom-item ${isNavActive("/") ? "active" : ""}`}
        >
          <LayoutDashboard size={16} aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link
          href="/contests"
          prefetch={false}
          className={`mobile-bottom-item ${isNavActive("/contests") ? "active" : ""}`}
        >
          <ListChecks size={16} aria-hidden="true" />
          <span>Contests</span>
        </Link>
        <Link
          href="/focus"
          prefetch={false}
          className={`mobile-bottom-item ${isNavActive("/focus") ? "active" : ""}`}
        >
          <Crosshair size={16} aria-hidden="true" />
          <span>Focus</span>
        </Link>
        <Link
          href="/calendar"
          prefetch={false}
          className={`mobile-bottom-item ${isNavActive("/calendar") ? "active" : ""}`}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span>Calendar</span>
        </Link>
        <button
          type="button"
          className="mobile-bottom-item"
          onClick={() => setMobileMoreOpen(true)}
          aria-label="More navigation pages"
        >
          <Menu size={16} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
