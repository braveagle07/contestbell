"use client";

import { useNow } from "@/lib/now";

interface StatusBarProps {
  primary: "ok" | "error" | "no-data";
  supplemental: "ok" | "error" | "unavailable";
  cachedAt: string;
}

export default function StatusBar({ primary, supplemental, cachedAt }: StatusBarProps) {
  const nowMs = useNow();
  const cachedMs = Date.parse(cachedAt);

  let updatedText = "Updated recently";
  if (nowMs !== null && Number.isFinite(cachedMs)) {
    const minsAgo = Math.max(0, Math.floor((nowMs - cachedMs) / 60000));
    if (minsAgo === 0) updatedText = "Updated just now";
    else updatedText = `Updated ${minsAgo} min ago`;
  }

  const hasPartialIssue = primary === "error" || supplemental === "error";

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
      role="status"
      aria-live="polite"
      aria-label="Data status"
    >
      <span
        className="text-[11px] font-mono tabular-nums"
        style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
      >
        {updatedText}
        {hasPartialIssue ? " · some sources unavailable" : ""}
      </span>
    </div>
  );
}
