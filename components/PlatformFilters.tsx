"use client";

import { ALL_PLATFORMS } from "@/lib/platforms";
import PlatformLogo from "./PlatformLogo";

interface PlatformFiltersProps {
  selected: string[];
  onChange: (platforms: string[]) => void;
}

export default function PlatformFilters({ selected, onChange }: PlatformFiltersProps) {
  const allSelected = selected.length === 0 || selected.length === ALL_PLATFORMS.length;

  const toggle = (platform: string) => {
    if (allSelected) {
      onChange([platform]);
    } else if (selected.includes(platform)) {
      const next = selected.filter(p => p !== platform);
      onChange(next.length === 0 ? [] : next);
    } else {
      const next = [...selected, platform];
      onChange(next.length === ALL_PLATFORMS.length ? [] : next);
    }
  };

  return (
    <div
      className="flex flex-wrap gap-2 items-center"
      role="group"
      aria-label="Filter contests by platform"
    >
      <button
        onClick={() => onChange([])}
        className={`chip ${allSelected ? "active" : ""}`}
        aria-pressed={allSelected}
      >
        All
      </button>

      {ALL_PLATFORMS.map((platform) => {
        const isActive = !allSelected && selected.includes(platform);
        return (
          <button
            key={platform}
            onClick={() => toggle(platform)}
            className={`chip ${isActive ? "active" : ""}`}
            aria-pressed={isActive}
          >
            <PlatformLogo platform={platform} size={14} />
            {platform}
          </button>
        );
      })}
    </div>
  );
}
