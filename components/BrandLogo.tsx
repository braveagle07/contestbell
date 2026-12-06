"use client";

import Image from "next/image";
import { BRAND_LOGOS } from "@/lib/platforms";

interface BrandLogoProps {
  variant?: "header" | "footer";
}

/**
 * ContestBell brand mark + live-text Sora 700 wordmark.
 * Swaps dark/light SVG marks purely via CSS `[data-theme="light"]` to prevent theme flash
 * and avoids single-axis Image distortion warnings.
 */
export default function BrandLogo({ variant = "header" }: BrandLogoProps) {
  const height = variant === "header" ? 38 : 28;
  // ViewBox is 140x96 -> exact proportional width
  const width = Math.round((height * 140) / 96);
  const fontSize = variant === "header" ? "1.1875rem" : "1.125rem";

  return (
    <span
      className="inline-flex items-center gap-2.5 select-none"
      style={{ opacity: variant === "footer" ? 0.9 : 1 }}
    >
      <Image
        src={BRAND_LOGOS.markDark}
        alt=""
        width={width}
        height={height}
        unoptimized
        priority={variant === "header"}
        className="brand-mark-dark flex-shrink-0"
        style={{ width, height }}
      />
      <Image
        src={BRAND_LOGOS.markLight}
        alt=""
        width={width}
        height={height}
        unoptimized
        priority={variant === "header"}
        className="brand-mark-light flex-shrink-0"
        style={{ width, height }}
      />
      <span
        style={{
          fontFamily: "var(--font-heading)",
          fontWeight: 700,
          fontSize,
          letterSpacing: "-0.025em",
          lineHeight: 1,
          whiteSpace: "nowrap",
        }}
      >
        <span style={{ color: "var(--text-primary)" }}>Contest</span>
        <span style={{ color: "var(--brand-amber)" }}>Bell</span>
      </span>
    </span>
  );
}
