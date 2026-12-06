"use client";

import Image from "next/image";
import { getPlatformLogo, getPlatformMonogram, getPlatformMonoBg } from "@/lib/platforms";

interface PlatformLogoProps {
  platform: string;
  size?: number;
  className?: string;
}

/**
 * Fixed-size neutral tile for all platform logos.
 * 28px in rows/chips/marquee, 36px in the hero card; 4px padding, hairline border,
 * object-fit: contain, readable on both dark and light themes.
 */
export default function PlatformLogo({
  platform,
  size = 28,
  className = "",
}: PlatformLogoProps) {
  const src = getPlatformLogo(platform);
  const mono = getPlatformMonogram(platform);
  const bg = getPlatformMonoBg(platform);
  const padding = 4;
  const innerSize = Math.max(12, size - padding * 2);

  if (src) {
    return (
      <span
        className={`platform-logo-tile ${className}`}
        data-platform={platform}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          padding,
          borderRadius: 6,
          overflow: "hidden",
          flexShrink: 0,
          background: "#ffffff",
          border: "1px solid var(--border-hover)",
        }}
        aria-label={`${platform} logo`}
        role="img"
      >
        <Image
          src={src}
          alt={`${platform} logo`}
          width={innerSize}
          height={innerSize}
          className="platform-logo"
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            display: "block",
          }}
          loading="eager"
          unoptimized
        />
      </span>
    );
  }

  // Monogram fallback only if a file is truly missing
  return (
    <span
      className={`monogram ${className}`}
      data-platform={platform}
      style={{
        width: size,
        height: size,
        background: bg,
        fontSize: Math.round(size * 0.38),
        borderRadius: 6,
      }}
      aria-label={`${platform} logo`}
      role="img"
    >
      {mono}
    </span>
  );
}
