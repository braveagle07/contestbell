"use client";

import { Moon, Palette, Sun, Volume2, VolumeX } from "lucide-react";
import type { PaletteId } from "@/lib/prefs";
import { applyThemeWithTransition, useClientPrefs, useContestData } from "@/lib/use-contests";
import AppShell from "@/components/AppShell";
import TzPicker from "@/components/TzPicker";

const PALETTE_OPTIONS: {
  id: PaletteId;
  name: string;
  description: string;
  swatches: string[];
}[] = [
  {
    id: "violet",
    name: "Indigo Violet (Default)",
    description: "Deep indigo-black backgrounds, layered violet surfaces, crisp amber bell accent.",
    swatches: ["#0B0A16", "#131124", "#6D4AFF", "#FFC145"],
  },
  {
    id: "forest",
    name: "Midnight Forest",
    description: "Ink green-black base, deep forest surfaces, high-contrast lime primary & mint accent.",
    swatches: ["#111914", "#202D25", "#C5F36B", "#78B9B0"],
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
  } = useClientPrefs();

  return (
    <AppShell
      availablePlatforms={availablePlatforms}
      onRefresh={() => void mutate()}
      isRefreshing={isValidating}
      mounted={mounted}
    >
      <div className="mb-6">
        <h1 className="h1 mb-1">Settings</h1>
        <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
          Swap design palettes, theme mode, timezone, and audio cues. All tokens update via CSS variables.
        </p>
      </div>

      <div className="space-y-5 max-w-2xl">
        {/* Palette Switcher (1B) */}
        <section className="detail-stat-card" aria-label="Color palette">
          <span className="detail-stat-label inline-flex items-center gap-1.5 mb-3">
            <Palette size={12} aria-hidden="true" />
            <span>Color Palette</span>
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PALETTE_OPTIONS.map((opt) => {
              const active = mounted && palette === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPalette(opt.id)}
                  aria-pressed={active}
                  className="p-3 rounded-md border text-left transition-colors"
                  style={{
                    background: active ? "var(--accent-glow)" : "var(--bg-overlay)",
                    borderColor: active ? "var(--accent-primary)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {opt.name}
                    </span>
                    <div className="flex items-center gap-1" aria-hidden="true">
                      {opt.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-3 h-3 rounded-full border"
                          style={{ background: hex, borderColor: "var(--border-hover)" }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs leading-snug" style={{ color: "var(--text-muted)" }}>
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Theme Mode */}
        <section className="detail-stat-card flex items-center justify-between gap-4" aria-label="Theme mode">
          <div>
            <span className="detail-stat-label">Appearance</span>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Toggle between crafted dark surfaces and designed off-white light surfaces.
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
        </section>

        {/* Timezone & Audio */}
        <section className="detail-stat-card flex items-center justify-between gap-4" aria-label="Timezone settings">
          <div>
            <span className="detail-stat-label">Timezone</span>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Used across dashboard cards, timeline axis, and calendar days.
            </p>
          </div>
          {mounted && <TzPicker value={timezone} onChange={setTimezone} />}
        </section>

        <section className="detail-stat-card flex items-center justify-between gap-4" aria-label="Sound cues">
          <div>
            <span className="detail-stat-label">In-tab Sound Alerts</span>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Optional gentle toast alerts before confirmed contests start.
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
        </section>
      </div>
    </AppShell>
  );
}
