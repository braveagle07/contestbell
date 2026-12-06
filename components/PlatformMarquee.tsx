"use client";

import PlatformLogo from "./PlatformLogo";
import { ALL_PLATFORMS } from "@/lib/platforms";

export default function PlatformMarquee() {
  // Duplicate for seamless loop
  const items = [...ALL_PLATFORMS, ...ALL_PLATFORMS];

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
            <PlatformLogo platform={platform} size={18} />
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
