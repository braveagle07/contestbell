"use client";

import { useCallback } from "react";
import { Share2, Download } from "lucide-react";
import { getSiteDisplayHost } from "@/lib/site-url";

interface StreakCardProps {
  streak: number;
  attended: number;
}

/** Renders the streak card to a 1080x1350 canvas and shares/downloads it */
export default function StreakCard({ streak, attended }: StreakCardProps) {
  const generate = useCallback(async () => {
    const canvas = document.createElement("canvas");
    canvas.width  = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d")!;

    // Background
    ctx.fillStyle = "#0E1116";
    ctx.fillRect(0, 0, 1080, 1350);

    // Dot grid pattern
    ctx.fillStyle = "rgba(255,255,255,0.025)";
    for (let x = 0; x < 1080; x += 24) {
      for (let y = 0; y < 1350; y += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Amber accent line at top
    const grad = ctx.createLinearGradient(0, 0, 1080, 0);
    grad.addColorStop(0, "#FFC145");
    grad.addColorStop(0.6, "transparent");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 4);

    // Border
    ctx.strokeStyle = "rgba(255,193,69,0.2)";
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 40, 1000, 1270);

    // "ContestBell" wordmark text
    ctx.fillStyle = "#FFC145";
    ctx.font = "bold 48px 'Sora', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ContestBell", 540, 160);

    // Tagline
    ctx.fillStyle = "rgba(250,247,240,0.4)";
    ctx.font = "28px 'JetBrains Mono', monospace";
    ctx.fillText("never miss a contest", 540, 210);

    // Divider
    ctx.strokeStyle = "rgba(255,193,69,0.15)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(120, 260); ctx.lineTo(960, 260);
    ctx.stroke();

    // Streak label
    ctx.fillStyle = "rgba(250,247,240,0.5)";
    ctx.font = "bold 28px 'Sora', system-ui, sans-serif";
    ctx.letterSpacing = "0.1em";
    ctx.fillText("STREAK", 540, 380);

    // Streak number (huge)
    ctx.fillStyle = "#FFC145";
    ctx.font = "bold 280px 'JetBrains Mono', monospace";
    ctx.fillText(`${streak}`, 540, 720);

    // Streak label emoji
    ctx.font = "bold 80px serif";
    ctx.fillText("🔥", 540, 830);

    // Attended label
    ctx.fillStyle = "rgba(250,247,240,0.5)";
    ctx.font = "bold 28px 'Sora', system-ui, sans-serif";
    ctx.fillText(`${attended} CONTESTS ATTENDED`, 540, 1000);

    // Bottom branding label (from configurable site URL)
    ctx.fillStyle = "rgba(250,247,240,0.3)";
    ctx.font = "24px 'JetBrains Mono', monospace";
    ctx.fillText(getSiteDisplayHost(), 540, 1230);

    // Convert to blob
    return new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/png");
    });
  }, [streak, attended]);

  const handleShare = useCallback(async () => {
    const blob = await generate();
    if (!blob) return;

    const file = new File([blob], "contestbell-streak.png", { type: "image/png" });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `My ContestBell Streak: ${streak} 🔥`,
          text: `I've attended ${attended} contests with a ${streak}-contest streak on ContestBell!`,
          files: [file],
        });
        return;
      } catch (e) {
        // Fall through to download
        if ((e as Error).name === "AbortError") return;
      }
    }

    // Fallback: download
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "contestbell-streak.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [generate, streak, attended]);

  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  return (
    <button
      onClick={handleShare}
      className="btn-ghost"
      aria-label={`Share streak card: ${streak} streak, ${attended} attended`}
      title="Share streak card"
      style={{ gap: 6 }}
    >
      {canShare ? (
        <Share2 size={13} aria-hidden="true" />
      ) : (
        <Download size={13} aria-hidden="true" />
      )}
      <span>Share card</span>
    </button>
  );
}
