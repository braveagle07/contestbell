"use client";

import Link from "next/link";
import { Check, Moon, Palette, Sun, Volume2, VolumeX } from "lucide-react";
import type { PaletteId } from "@/lib/prefs";
import { applyThemeWithTransition, useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import { PageHeader, Section } from "@/components/LayoutPrimitives";
import TzPicker from "@/components/TzPicker";

const PALETTE_OPTIONS: {
  id: PaletteId;
  name: string;
  description: string;
  preview: {
    bg: string;
    surface: string;
    primary: string;
    primaryInk: string;
    bell: string;
    text: string;
  };
}[] = [
  {
    id: "copper",
    name: "Copper Editorial",
    description: "Warm charcoal surfaces, copper accents, and an amber bell highlight.",
    preview: {
      bg: "#14100E",
      surface: "#1E1815",
      primary: "#E8985A",
      primaryInk: "#14100E",
      bell: "#FFC145",
      text: "#F3EBE2",
    },
  },
  {
    id: "forest",
    name: "Midnight Forest",
    description: "Deep forest-ink backdrop with high-contrast lime and mint accents.",
    preview: {
      bg: "#111914",
      surface: "#202D25",
      primary: "#C5F36B",
      primaryInk: "#111914",
      bell: "#FFC145",
      text: "#E9E8DC",
    },
  },
  {
    id: "violet",
    name: "Indigo Violet",
    description: "Indigo-black surfaces paired with electric violet controls.",
    preview: {
      bg: "#0B0A16",
      surface: "#131124",
      primary: "#6D4AFF",
      primaryInk: "#FFFFFF",
      bell: "#FFC145",
      text: "#F5F3FF",
    },
  },
  {
    id: "arctic",
    name: "Arctic Cyan",
    description: "Deep icy navy surfaces with crisp cyan highlights and amber accents.",
    preview: {
      bg: "#0A1018",
      surface: "#111A26",
      primary: "#4CC9F0",
      primaryInk: "#0A1018",
      bell: "#FFC145",
      text: "#E8F1F8",
    },
  },
  {
    id: "graphite",
    name: "Graphite Amber",
    description: "Neutral monochrome charcoal paired directly with warm ContestBell amber.",
    preview: {
      bg: "#0F0F10",
      surface: "#181819",
      primary: "#FFC145",
      primaryInk: "#0F0F10",
      bell: "#FFC145",
      text: "#F2F2F3",
    },
  },
];

export default function SettingsPage() {
  const { availablePlatforms, isValidating, mutate, mounted } = useContestData();
  const {
    timezone,
    setTimezone,
    theme,
    palette,
    setPalette,
    soundOn,
    toggleSound,
    showCountdownInTitle,
    setShowCountdownInTitle,
  } = useClientPrefs();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <PageHeader
        title="Settings"
        description="Choose a color palette, light or dark mode, timezone, and sound alerts."
      />

      <div className="max-w-3xl">
        {/* Palette Switcher with live mini-previews */}
        <Section
          title="Color Palette"
          subtitle="Saved automatically in this browser, and synced to your Google account when signed in."
          ariaLabel="Color palette"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {PALETTE_OPTIONS.map((opt) => {
              const active = mounted && palette === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPalette(opt.id)}
                  aria-pressed={active}
                  className="detail-stat-card flex flex-col justify-between text-left transition-colors"
                  style={{
                    borderColor: active ? "var(--accent-primary)" : "var(--border)",
                    background: active ? "var(--accent-glow)" : "var(--bg-raised)",
                  }}
                >
                  <div>
                    {/* Mini live palette preview */}
                    <div
                      className="rounded-md p-2.5 mb-3 border"
                      style={{
                        background: opt.preview.bg,
                        borderColor: "rgba(255,255,255,0.08)",
                      }}
                      aria-hidden="true"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full"
                          style={{ background: opt.preview.bell }}
                        />
                        <span
                          className="text-[9px] font-mono px-1.5 py-0.5 rounded font-semibold"
                          style={{
                            background: opt.preview.primary,
                            color: opt.preview.primaryInk,
                          }}
                        >
                          LIVE
                        </span>
                      </div>
                      <div
                        className="rounded p-2 flex items-center justify-between gap-2"
                        style={{ background: opt.preview.surface }}
                      >
                        <div className="space-y-1 flex-1">
                          <div
                            className="h-1.5 w-3/4 rounded"
                            style={{ background: opt.preview.text, opacity: 0.85 }}
                          />
                          <div
                            className="h-1 w-1/2 rounded"
                            style={{ background: opt.preview.text, opacity: 0.45 }}
                          />
                        </div>
                        <span
                          className="w-4 h-4 rounded-sm flex-shrink-0"
                          style={{ background: opt.preview.primary }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold inline-flex items-center gap-1.5" style={{ color: "var(--text-primary)" }}>
                        <Palette size={13} aria-hidden="true" />
                        <span>{opt.name}</span>
                      </span>
                      {active && (
                        <Check size={14} style={{ color: "var(--accent-text)" }} aria-hidden="true" />
                      )}
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Preferences" ariaLabel="Theme, timezone and audio settings">
          <div className="grid grid-cols-1 gap-4">
            <div className="detail-stat-card flex items-center justify-between gap-4">
              <div>
                <span className="detail-stat-label">Appearance</span>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Switch between dark surfaces and warm light surfaces.
                </p>
              </div>
              <div className="inline-flex gap-2">
                <button
                  type="button"
                  onClick={(e) => applyThemeWithTransition("dark", e.clientX, e.clientY)}
                  aria-pressed={mounted && theme === "dark"}
                  className={`chip ${mounted && theme === "dark" ? "active" : ""}`}
                >
                  <Moon size={13} aria-hidden="true" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => applyThemeWithTransition("light", e.clientX, e.clientY)}
                  aria-pressed={mounted && theme === "light"}
                  className={`chip ${mounted && theme === "light" ? "active" : ""}`}
                >
                  <Sun size={13} aria-hidden="true" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            <div className="detail-stat-card flex items-center justify-between gap-4">
              <div>
                <span className="detail-stat-label">Timezone</span>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Applied across contest cards, calendar days, and the timeline.
                </p>
              </div>
              {mounted && <TzPicker value={timezone} onChange={setTimezone} />}
            </div>

            <div className="detail-stat-card flex items-center justify-between gap-4">
              <div>
                <span className="detail-stat-label">In-tab Sound Alerts</span>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Play a gentle alert chime before confirmed contests start.
                </p>
              </div>
              <button
                type="button"
                className={`chip ${soundOn ? "active" : ""}`}
                aria-pressed={soundOn}
                onClick={toggleSound}
              >
                {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{soundOn ? "On" : "Off"}</span>
              </button>
            </div>

            <div className="detail-stat-card flex items-center justify-between gap-4">
              <div>
                <span className="detail-stat-label">Show countdown in tab title</span>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  When signed in, show a countdown in the browser tab for your next reminded contest within 24 hours.
                </p>
              </div>
              <button
                type="button"
                className={`chip ${showCountdownInTitle ? "active" : ""}`}
                aria-pressed={mounted ? showCountdownInTitle : true}
                aria-label="Show countdown in tab title"
                onClick={() => setShowCountdownInTitle(!showCountdownInTitle)}
              >
                <span>{mounted && !showCountdownInTitle ? "Off" : "On"}</span>
              </button>
            </div>
          </div>

          <p className="text-xs mt-4" style={{ color: "var(--text-muted)" }}>
            Looking to change your default &ldquo;Remind me before&rdquo; times?{" "}
            <Link href="/reminders" className="underline" style={{ color: "var(--accent-text)" }}>
              Edit default reminders &rarr;
            </Link>
          </p>
        </Section>
      </div>
    </AppShell>
  );
}
