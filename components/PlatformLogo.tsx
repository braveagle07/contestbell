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
 * Dark and light logos both read in both themes (object-contain, white tile bg).
 */
export default function PlatformLogo({ platform, size = 22, className = "" }: PlatformLogoProps) {
  const src = getPlatformLogo(platform);
  const mono = getPlatformMonogram(platform);
  const bg = getPlatformMonoBg(platform);

  if (src) {
    return (
      <span
        className={`platform-logo-tile ${className}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          borderRadius: 4,
          overflow: "hidden",
          flexShrink: 0,
          background: "rgba(255,255,255,0.92)",
          border: "1px solid rgba(0,0,0,0.07)",
        }}
        aria-label={`${platform} logo`}
      >
        <Image
          src={src}
          alt={`${platform} logo`}
          width={size - 4}
          height={size - 4}
          className="platform-logo"
          style={{ width: size - 4, height: size - 4, objectFit: "contain" }}
          loading="eager"
          unoptimized
        />
      </span>
    );
  }

  // Monogram fallback
  return (
    <span
      className={`monogram ${className}`}
      style={{
        width: size,
        height: size,
        background: bg,
        fontSize: size * 0.42,
      }}
      aria-label={`${platform} logo`}
      role="img"
    >
      {mono}
    </span>
  );
}
