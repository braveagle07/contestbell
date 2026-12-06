"use client";

import PlatformLogo from "./PlatformLogo";
import { ALL_PLATFORMS } from "@/lib/platforms";

interface PlatformMarqueeProps {
  platforms?: string[];
}

export default function PlatformMarquee({
  platforms = ALL_PLATFORMS,
}: PlatformMarqueeProps) {
  if (platforms.length === 0) return null;

  // Duplicate for seamless loop
  const items = [...platforms, ...platforms];

  return (
    <div
      className="marquee-wrap overflow-hidden border-hairline-t border-hairline-b"
      style={{ padding: "10px 0" }}
      aria-label="Supported platforms"
      role="region"
    >
      <div className="marquee-track" aria-hidden="true">
        {items.map((platform, i) => (
          <div
            key={`${platform}-${i}`}
            className="flex items-center gap-2 px-6"
            style={{ minWidth: "max-content" }}
          >
            <PlatformLogo platform={platform} size={28} />
            <span
              className="text-[var(--text-muted)] text-xs font-medium"
              style={{ fontFamily: "var(--font-ui)" }}
            >
              {platform}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
