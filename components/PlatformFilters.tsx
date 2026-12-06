"use client";

import { LayoutGroup, m } from "motion/react";
import { ALL_PLATFORMS } from "@/lib/platforms";
import { SPRINGS } from "@/lib/motion";
import PlatformLogo from "./PlatformLogo";

interface PlatformFiltersProps {
  selected: string[];
  onChange: (platforms: string[]) => void;
  platforms?: string[];
}

export default function PlatformFilters({
  selected,
  onChange,
  platforms = ALL_PLATFORMS,
}: PlatformFiltersProps) {
  const selectedVisibleCount = platforms.filter((p) => selected.includes(p)).length;
  const allSelected =
    selected.length === 0 ||
    (platforms.length > 0 && selectedVisibleCount === platforms.length);

  const toggle = (platform: string) => {
    if (allSelected) {
      onChange([platform]);
    } else if (selected.includes(platform)) {
      const next = selected.filter((p) => p !== platform);
      onChange(next.length === 0 ? [] : next);
    } else {
      const next = [...selected, platform];
      onChange(next.length >= platforms.length ? [] : next);
    }
  };

  return (
    <LayoutGroup id="platform-filter-group">
      <div
        className="flex flex-wrap gap-2 items-center"
        role="group"
        aria-label="Filter contests by platform"
      >
        <button
          type="button"
          onClick={() => onChange([])}
          className={`chip relative ${allSelected ? "active" : ""}`}
          aria-pressed={allSelected}
        >
          {allSelected && (
            <m.span
              layoutId="filter-all-indicator"
              transition={SPRINGS.snappy}
              className="chip-active-dot"
              aria-hidden="true"
            />
          )}
          <span className="relative z-10">All</span>
        </button>

        {platforms.map((platform) => {
          const isActive = !allSelected && selected.includes(platform);
          return (
            <button
              type="button"
              key={platform}
              onClick={() => toggle(platform)}
              className={`chip relative ${isActive ? "active" : ""}`}
              aria-pressed={isActive}
            >
              {isActive && (
                <m.span
                  layoutId={`filter-dot-${platform}`}
                  transition={SPRINGS.snappy}
                  className="chip-active-dot"
                  aria-hidden="true"
                />
              )}
              <PlatformLogo platform={platform} size={28} />
              <span className="relative z-10">{platform}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
